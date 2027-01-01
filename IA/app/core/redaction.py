"""Same rules as backend-next/src/core/logging/redaction.ts."""

import re
from collections.abc import Iterable, Mapping
from typing import Any, cast

from pydantic import SecretStr

REDACTED = "[REDACTED]"

_SENSITIVE_KEY = re.compile(
    r"pass(word|wd|phrase)|token|secret|cookie|authorization|api[-_]?key"
    r"|private[-_]?key|credential|connection[-_]?string|backup[-_]?code|captcha|otp",
    re.IGNORECASE,
)

# Amounts of text, such as `max_output_tokens`: settings, not credentials.
_TOKEN_COUNT = re.compile(r"(max|input|output|total)[-_]?tokens", re.IGNORECASE)

# A rule looks once at each word, from where it starts, and never at each of its letters up to the
# end of the text: an application that wants to would keep a worker busy for minutes.
_TEXT_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    # scheme://user:password@host
    (re.compile(r"((?<![\w+.-])[\w+.-]*://[^\s:/@]*):[^\s@]{1,500}@"), rf"\1:{REDACTED}@"),
    (re.compile(r"\b(bearer|basic)\s+[\w.~+/=-]+", re.I), rf"\1 {REDACTED}"),
    (
        re.compile(
            # Not twice: it would take the `;` that follows with it.
            r"\b((?:access_|refresh_)?token|code|password|secret|api_?key)=(?!\[REDACTED\])"
            r"[^\s&\"']+",
            re.I,
        ),
        rf"\1={REDACTED}",
    ),
)


def redact_text(text: str) -> str:
    for pattern, replacement in _TEXT_RULES:
        text = pattern.sub(replacement, text)
    return text


def _is_sensitive(key: str) -> bool:
    return bool(_SENSITIVE_KEY.search(key)) and not _TOKEN_COUNT.search(key)


def redact(value: Any) -> Any:
    """Deep copy without sensitive values."""
    if isinstance(value, SecretStr):
        return REDACTED
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, Mapping):
        return {
            key: REDACTED if _is_sensitive(str(key)) else redact(inner)
            for key, inner in cast("Mapping[object, Any]", value).items()
        }
    if isinstance(value, (list, tuple, set, frozenset)):
        return [redact(item) for item in cast("Iterable[Any]", value)]
    return value


# Free text: a prompt, or what an application answered

_CONTENT_RULES: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S
    ),
    # JSON Web Tokens
    re.compile(r"(?<![\w-])(?=[\w-]*?\beyJ)[\w-]+\.[\w-]+\.[\w-]*"),
    # OpenAI and Anthropic, GitHub, Slack, Google, xAI, AWS
    re.compile(
        r"\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|xox[abeprs]-[\w-]{10,}"
        r"|AIza[\w-]{30,}|xai-\w{20,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b"
    ),
    re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b"),
)
# The value of a header or of a JSON field, up to its end.
_NAMED = re.compile(
    r"(\b(?:(?<!set-)cookie|authorization|x-api-key)\s*:\s*)[^\r\n]+"
    r"|(\"(?:password|passwd|secret|client_secret|api_?key|access_token|refresh_token)\""
    r"\s*:\s*\")(?:[^\"\\]|\\.)*",
    re.I,
)
# A cookie that an application sets: how it is protected is not a secret, its value is.
# Without a word boundary: in a JSON text, the end of the line before is written `\n`.
_SET_COOKIE = re.compile(r"(set-cookie\s*:\s*)([^\r\n]+)", re.I)
_COOKIE_NAME = re.compile(r"[\w.-]{1,60}(?==)", re.ASCII)
_COOKIE_ATTRIBUTE = re.compile(
    r"secure|httponly|partitioned|samesite=(?:strict|lax|none)|max-age=-?\d{1,12}"
    r"|path=/[\w./-]{0,60}|domain=[\w.-]{1,100}|expires=[\w ,:+-]{1,40}",
    re.I | re.ASCII,
)


def _set_cookie(header: re.Match[str]) -> str:
    """Its name, and the attributes that a browser knows. All the rest is hidden."""
    cookie, *attributes = header[2].split(";")
    name = _COOKIE_NAME.match(cookie)
    kept = [f"{name[0]}={REDACTED}" if name else REDACTED]
    for attribute in map(str.strip, attributes):
        if attribute:
            kept.append(attribute if _COOKIE_ATTRIBUTE.fullmatch(attribute) else REDACTED)
    return header[1] + "; ".join(kept)


def redact_data(value: Any) -> Any:
    """The same for each text of JSON values, before they are written as JSON."""
    if isinstance(value, str):
        return redact_content(value)
    if isinstance(value, Mapping):
        return {
            key: REDACTED
            if isinstance(inner, str) and _is_sensitive(str(key))
            else redact_data(inner)
            for key, inner in cast("Mapping[object, Any]", value).items()
        }
    if isinstance(value, (list, tuple)):
        return [redact_data(inner) for inner in cast("Iterable[Any]", value)]
    return value


def redact_content(text: str) -> str:
    """Hides secrets and e-mail addresses in a text that others will read.

    Hosts, URLs and IP addresses stay: a security analysis needs them.
    """
    text = _SET_COOKIE.sub(_set_cookie, text)
    text = _NAMED.sub(lambda m: f"{m[1] or m[2]}{REDACTED}", text)
    for rule in _CONTENT_RULES:
        text = rule.sub(REDACTED, text)
    return redact_text(text)
