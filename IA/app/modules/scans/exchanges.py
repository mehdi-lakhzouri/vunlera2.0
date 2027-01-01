"""Turns a request and its answer into what can be kept: what matters, without its secrets.

A message holds much more than an alert: cookies, forms, whole pages. What cannot be masked
is not kept, and here again nothing recognises every secret.
"""

import json
import re
from collections.abc import Collection, Iterable
from dataclasses import dataclass
from html import escape

from app.integrations.zap.history import Exchange
from app.modules.scans.extracts import differences, extract, positions
from app.modules.scans.masking import MAX_INPUT, hide, mask_text, mask_url

_HEAD = 8_000
# Most pages are shorter, and whole. Of the others, see extracts.py.
_BODY = 32_000
# A secret may become longer when it is hidden.
_MASKED_BODY = 4 * _BODY
# The last line of a head that is not whole.
_CUT = "[… cut …]"
# Read around an extract and cut once masked: a secret that starts outside of the extract
# is only recognised with its beginning.
_EDGE = 300
_MASK = "***"

_STATUS = re.compile(r"HTTP/\S+ +([1-9]\d{2})\b")
_SCHEMES = frozenset({"basic", "bearer", "digest", "negotiate", "ntlm"})
_SECRET_HEADER = re.compile(
    r"authorization|token|secret|api-?key|session|csrf|xsrf|passw|jwt|signature|credential"
    r"|^x-auth",
    re.IGNORECASE,
)
# It only names headers and permissions, and some rules are about it.
_CORS = "access-control-"
_ADDRESSES = frozenset({"location", "content-location", "referer", "origin"})
_TEXTUAL = re.compile(r"text/|json|xml|javascript|ecmascript|form-|graphql", re.IGNORECASE)

# Shorter than the names of masking.py: a page is full of `code`, `key` and `design`.
_WORD = (
    r"(?:pass|pwd|token|secret|api_?key|private_?key|sess|auth(?!or)|csrf|xsrf"
    r"|(?<![a-z])(?:otp|sid)(?![a-z])|cookie|credential|jwt|mail|phone|iban|ssn|card)"
)
_SECRET_WORD = re.compile(_WORD, re.IGNORECASE)
_NAME = rf"[\w.\[\]-]{{0,60}}{_WORD}[\w.\[\]-]{{0,60}}"
_START = r"(?<![\w.\[\]-])"
_BODY_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    # {"token": "…"}, var token = "…", data-token="…"
    (
        re.compile(
            rf"({_START}{_NAME}[\"']?\s{{0,9}}[:=]\s{{0,9}}([\"']))(?:(?!\2)[^\\\r\n]|\\.)+", re.I
        ),
        rf"\1{_MASK}",
    ),
    # {"otp": 123456}
    (re.compile(rf"({_START}{_NAME}[\"']\s{{0,9}}:\s{{0,9}})-?\d[\d.]*", re.I), rf"\1{_MASK}"),
    # password=…&next=/
    (re.compile(rf"({_START}{_NAME}=)[^\s&;\"'<>]+", re.I), rf"\1{_MASK}"),
    # <password>…</password>
    (re.compile(rf"(<{_NAME}(?:\s[^<>]*)?>)[^<]+", re.I), rf"\1{_MASK}"),
    # A field of a multipart form
    (
        re.compile(
            rf"(name=\"{_NAME}\"[^\r\n]{{0,500}}(?:\r?\n[^\r\n]{{1,500}}){{0,5}}\r?\n\r?\n)"
            r"[^\r\n]+",
            re.I,
        ),
        rf"\1{_MASK}",
    ),
)
_FIELD = re.compile(r"<(?:input|meta|param)\b[^<>]*>", re.IGNORECASE)
_SECRET_FIELD = re.compile(
    rf"\b(?:name|id|type|autocomplete)\s*=\s*[\"']?{_NAME}(?![\w-])", re.IGNORECASE
)
_FIELD_VALUE = re.compile(
    r"(\b(?:value|content)\s*=\s*)(?:\"[^\"]*\"|'[^']*'|[^\s\"'>]+)", re.IGNORECASE
)


@dataclass(frozen=True, slots=True)
class KeptExchange:
    """Can be stored, and read by whoever reads the alert."""

    request_head: str
    request_body: str | None
    status_code: int | None
    response_head: str | None
    response_body: str | None
    # Of the whole body, in characters.
    response_length: int
    # A part of it was too long, or is not a text.
    truncated: bool


def requested_url(exchange: Exchange) -> str:
    """Fails when the request cannot be read: then nothing can be masked either."""
    _method, url, _version = exchange.request_head.split("\n", 1)[0].split()
    return url


def whole(head: str) -> bool:
    """Whether a header that is not in a head that was kept was not sent either."""
    # Before the line that tells it, a head was cut at its limit.
    return len(head) < _HEAD and not head.endswith(_CUT)


def keep(
    exchange: Exchange,
    shown: Iterable[str] = (),
    secrets: Collection[str] = (),
    other: Exchange | None = None,
) -> KeptExchange:
    """`shown`: what an extract should be around, such as the evidence of the alert.

    `other`: of the same alert. An attack is often proven by what it changed in the answer.
    """
    known = _written(secrets)
    around = [hide(text, known) for text in shown if text]
    first, _, headers = exchange.request_head.partition("\n")
    method, url, version = first.split()
    asked = f"{method[:20]} {mask_url(hide(url, known), 2_000)} {version[:20]}"
    answered, _, answer_headers = exchange.response_head.partition("\n")
    status = _STATUS.match(answered)

    request_head, cut_1 = _head(asked, headers, known)
    response_head, cut_2 = _head(mask_text(answered, 200) or "", answer_headers, known)
    sent, answer = (other.request_body, other.response_body) if other else ("", "")
    request_body, cut_3 = _body(exchange.request_body, headers, around, known, sent)
    response_body, cut_4 = _body(exchange.response_body, answer_headers, around, known, answer)
    return KeptExchange(
        request_head=request_head,
        request_body=request_body,
        status_code=int(status[1]) if status else None,
        # Without a status, ZAP writes an answer that never came.
        response_head=response_head if status else None,
        response_body=response_body if status else None,
        response_length=len(exchange.response_body),
        truncated=cut_1 or cut_2 or cut_3 or cut_4,
    )


def _written(secrets: Collection[str]) -> list[str]:
    """As a page and a JSON document write them too."""
    forms = {f for s in secrets for f in (s, json.dumps(s)[1:-1], escape(s))}
    # The longest first: one may hold another.
    return sorted(forms, key=len, reverse=True)


def _head(first: str, headers: str, secrets: Collection[str]) -> tuple[str, bool]:
    lines = [first, *(_header(hide(h, secrets)) for h in headers[: 2 * _HEAD].splitlines() if h)]
    head = "\n".join(lines)
    if len(head) < _HEAD and len(headers) <= 2 * _HEAD:
        return head, False
    return f"{head[: _HEAD - len(_CUT) - 1]}\n{_CUT}", True


def _header(line: str) -> str:
    name, _, value = line.partition(":")
    value, lower = value.strip(), name.strip().lower()
    if lower == "cookie":
        kept = "; ".join(_named(pair) for pair in value.split(";"))
    elif lower == "set-cookie":
        cookie, _, attributes = value.partition(";")
        # The rules about the cookies need them.
        kept = "; ".join(filter(None, (_named(cookie), mask_text(attributes, 500))))
    elif _SECRET_HEADER.search(lower) and not lower.startswith(_CORS):
        scheme = value.partition(" ")[0]
        kept = f"{scheme} {_MASK}" if scheme.lower() in _SCHEMES else _MASK
    elif lower in _ADDRESSES:
        kept = mask_url(value, 2_000)
    else:
        kept = mask_text(value, _HEAD) or ""
    return f"{mask_text(name, 100) or ''}: {kept}"


def _named(cookie: str) -> str:
    name, equals, _ = cookie.strip().partition("=")
    return f"{mask_text(name, 100) or ''}={_MASK}" if equals else _MASK


def _body(
    body: str, headers: str, around: Iterable[str], secrets: Collection[str], other: str
) -> tuple[str | None, bool]:
    if not body.strip():
        return None, False
    kind = re.search(r"^content-type:([^\r\n]*)", headers, re.IGNORECASE | re.MULTILINE)
    if kind and not _TEXTUAL.search(kind[1]):
        return None, True
    text = hide(body, secrets)
    if len(text) <= _BODY:
        return mask_body(text, _MASKED_BODY), False

    def part(start: int, end: int) -> str:
        before, after = min(_EDGE, start), min(_EDGE, len(text) - end)
        masked = mask_body(text[start - before : end + after], _MASKED_BODY) or ""
        return masked[before : len(masked) - after]

    points = [*positions(text, around), *differences(text, hide(other, secrets))]
    return extract(text, points, _BODY, part), True


def mask_body(text: str, limit: int) -> str | None:
    """Also for what the scanner quotes of a body: it must hide the same, to be found in it."""
    text = text[: max(limit, MAX_INPUT)]
    # Every rule needs one of the words, and most of the pages have none.
    if _SECRET_WORD.search(text):
        text = _FIELD.sub(_field, text)
        for pattern, replacement in _BODY_RULES:
            text = pattern.sub(replacement, text)
    return mask_text(text, limit)


def _field(tag: re.Match[str]) -> str:
    """The value of a field of a form, or of a meta, whose name says that it is a secret."""
    if not _SECRET_FIELD.search(tag[0]):
        return tag[0]
    return _FIELD_VALUE.sub(rf'\1"{_MASK}"', tag[0])
