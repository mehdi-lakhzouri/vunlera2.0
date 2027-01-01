"""Hides the secrets in what a scan keeps of an application: addresses and evidence.

It cannot recognise everything: the texts are also short. See exchanges.py for the messages.
"""

import re
from collections.abc import Collection
from urllib.parse import quote, quote_plus, unquote_plus, urlsplit, urlunsplit

from app.core.redaction import REDACTED, redact_content

# Regular expressions run on what an application chose to answer.
MAX_INPUT = 10_000
_MASK = "***"
_SHORTEST_SECRET = 6
_SENSITIVE_NAME = re.compile(
    r"pass|pwd|token|secret|key|sess|sid|auth|sig|csrf|xsrf|nonce|code|otp|cookie|credential"
    r"|jwt|mail|phone|card|iban|ssn",
    re.IGNORECASE,
)
# The rules start where a word starts, not at each of its letters: a long page would take
# seconds.
#
# Letters and digits together, too long for a word or an identifier. It may also be a path.
_LONG = re.compile(r"(?<![\w+/=-])(?=[\w+/=-]*\d)(?=[\w+/=-]*[A-Za-z])[\w+/=-]{24,}")
# No segment of a path is written like this, and nearly all of a random value is.
_RANDOM = re.compile(r"(?=.*\d)(?=.*[a-z])(?=.*[A-Z])|.*[+=]")
_UUID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.IGNORECASE)
_MATRIX = re.compile(r"(;[\w-]+=)[^;/?#]*")
_NAMED_VALUE = re.compile(
    r"(?<![\w-])((?=[\w-]*(?:sess|sid|csrf|xsrf|token|auth|jwt))[\w-]+\s*=\s*)[^\s;&\"'<>]+",
    re.IGNORECASE,
)
# Payment cards and other long numbers. A date in seconds has ten digits.
_NUMBER = re.compile(r"\b\d(?:[ -]?\d){12,}\b")


def _storable(text: str, limit: int = 0) -> str:
    """PostgreSQL refuses a NUL, and UTF-8 half a surrogate pair."""
    return text[: max(limit, MAX_INPUT)].replace("\x00", "").encode("utf-8", "replace").decode()


def _segment(segment: str) -> str:
    if "." in segment or _UUID.fullmatch(segment):
        return segment
    return _MASK if _LONG.fullmatch(segment) else segment


def _long(found: re.Match[str]) -> str:
    """A path keeps its segments, as in an address: it tells where a page sends its reader."""
    first, *segments = found[0].split("/")
    # After its host, or the port of its host.
    begins = not first or first.isdigit() or found.string[max(0, found.start() - 1)] == "."
    if not segments or not begins or any(map(_RANDOM.match, (first, *segments))):
        return REDACTED
    return "/".join(map(_segment, (first, *segments)))


def _parameter(parameter: str) -> str:
    name, equals, value = parameter.partition("=")
    if not value:
        return parameter
    hidden = _SENSITIVE_NAME.search(name) or _LONG.search(value) or "@" in value or "%40" in value
    return f"{name}{equals}{_MASK}" if hidden else parameter


def hide(text: str, secrets: Collection[str]) -> str:
    """Values that are known, as they are and as an address writes them."""
    for secret in secrets:
        for form in (secret, quote(secret, safe=""), quote_plus(secret)):
            text = text.replace(form, _MASK)
    return text


def secrets_in(url: str) -> list[str]:
    """What the names of an address tell to be secret. A text may repeat it without its name.

    The short ones are left out: they would hide parts of any word.
    """
    # The name and the value of `;jsessionid=…` and of `?sid=…`
    pairs = re.findall(r"[;?&#]([^=;?&#/]+)=([^;?&#]+)", _storable(url))
    values = {
        form
        for name, value in pairs
        if _SENSITIVE_NAME.search(name)
        for form in (value, unquote_plus(value))
        if len(form) >= _SHORTEST_SECRET
    }
    # The longest first: one may hold another.
    return sorted(values, key=len, reverse=True)


def mask_url(url: str, limit: int = 600) -> str:
    text = _storable(url)
    try:
        parts = urlsplit(text)
    except ValueError:
        return mask_text(text, limit) or _MASK
    path = "/".join(_segment(s) for s in _MATRIX.sub(rf"\1{_MASK}", parts.path).split("/"))
    query = "&".join(_parameter(p) for p in parts.query.split("&"))
    fragment = "&".join(_parameter(p) for p in parts.fragment.split("&"))
    netloc = parts.netloc.rpartition("@")[2]
    masked = urlunsplit((parts.scheme, netloc, path, query, fragment))
    return redact_content(masked).replace(REDACTED, _MASK)[:limit]


def mask_text(text: str, limit: int) -> str | None:
    """None for an empty text."""
    masked = redact_content(_storable(text, limit).strip())
    masked = _NAMED_VALUE.sub(rf"\g<1>{REDACTED}", masked)
    masked = _NUMBER.sub(REDACTED, _LONG.sub(_long, masked))
    return masked[:limit] or None
