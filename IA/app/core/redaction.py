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

_TEXT_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    # scheme://user:password@host
    (re.compile(r"(\b[a-z][\w+.-]*://[^\s:/@]*):[^\s@]+@", re.I), rf"\1:{REDACTED}@"),
    (re.compile(r"\b(bearer|basic)\s+[\w.~+/=-]+", re.I), rf"\1 {REDACTED}"),
    (
        re.compile(
            r"\b((?:access_|refresh_)?token|code|password|secret|api_?key)=[^\s&\"']+", re.I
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
