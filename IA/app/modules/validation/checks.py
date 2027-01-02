"""What the code sees by itself in a stored answer, for the weaknesses where it can.

The model may only see what it expects, or believe what the page says of itself. This does not
depend on it. None: the answer does not tell. Then the model reads it, and `grounding.py` checks
its words.
"""

import re
from collections.abc import Iterable
from urllib.parse import urlsplit

from app.modules.findings.enums import ExchangeKind
from app.modules.tools.catalog import ExchangeExcerpt, ExchangeExcerpts
from app.modules.validation.enums import Check
from app.modules.validation.grounding import is_a_status
from app.modules.validation.rules import EFFECTS

# The header that a rule did not see, by its alert. The other alerts are about its value.
_HEADERS = {
    "10019-1": "content-type",
    "10020-1": "x-frame-options",
    "10021": "x-content-type-options",
    "10035-1": "strict-transport-security",
    "10038-1": "content-security-policy",
    "10063-1": "permissions-policy",
}
# The policy protects a page from framing without `X-Frame-Options`.
_FRAMING = re.compile(r"^content-security-policy:.*frame-ancestors", re.IGNORECASE | re.MULTILINE)
# These directives of a policy are not covered by its `default-src`. The scanner also reports one
# that allows everything: to find them all does not refute it.
_NO_FALLBACK = ("10055-13", {"frame-ancestors", "form-action", "base-uri"})
# The attribute of a cookie, the same way.
_ATTRIBUTES = {"10010": "httponly", "10011": "secure", "10054-1": "samesite"}

# These headers are the weakness, whatever they hold.
_LEAKS = {
    "10037": {"x-powered-by"},
    "10039": {"x-backend-server"},
    "10061": {"x-aspnet-version", "x-aspnetmvc-version"},
}
# This one is about the number, and not about the name of the product. As ZAP reads it.
_SERVER_VERSION, _VERSION = "10036-2", re.compile(r"\d+\.\d+")
_ANY_ORIGIN = "10098"

_REFLECTED, _STORED = "40012", "40014"
_HTML = ("text/html", "application/xhtml+xml")

_REDIRECTION, _BY_LOCATION = "20019", "20019-1"
_ABSOLUTE = re.compile(r"//|[a-z][a-z\d+.-]*:")
_HOST = re.compile(r"https?:/*([^/?#\\\s'\";]+)", re.IGNORECASE)

_EFFECTS = frozenset(str(rule) for rule in EFFECTS)


def checked(alert_ref: str, param: str | None, kept: ExchangeExcerpts) -> Check | None:
    """`kept`: only what is still as it was collected."""
    observed = _of(kept, ExchangeKind.OBSERVED)
    if observed is None or observed.response_head is None:
        return None
    rule = alert_ref.partition("-")[0]
    if rule in _EFFECTS:
        return _effect(kept, observed)
    if rule in {_REFLECTED, _STORED}:
        return _markup(rule, kept, observed)
    if not observed.response_head_whole:
        return None
    if rule == _REDIRECTION:
        return _redirection(alert_ref, kept, observed)
    return _of_the_headers(alert_ref, param, observed.response_head)


def is_absent(alert_ref: str, param: str | None, response_head: str) -> bool | None:
    """Do the whole headers of an answer lack what the rule reports as absent?"""
    # Some rules have a single alert, which ZAP numbers with or without a suffix.
    known = (alert_ref, alert_ref.partition("-")[0])
    values = _headers(response_head)
    if attribute := next((_ATTRIBUTES[ref] for ref in known if ref in _ATTRIBUTES), None):
        cookies = [
            {part.partition("=")[0].strip() for part in value.split(";")}
            for name, value in values
            if name == "set-cookie" and param and value.startswith(f"{param.casefold()}=")
        ]
        return any(attribute not in cookie for cookie in cookies) if cookies else None
    if alert_ref == _NO_FALLBACK[0]:
        policies = [value for name, value in values if name == "content-security-policy"]
        given = {part.split()[0] for part in re.split("[;,]", ";".join(policies)) if part.strip()}
        return True if policies and _NO_FALLBACK[1] - given else None
    header = next((_HEADERS[ref] for ref in known if ref in _HEADERS), None)
    if header is None:
        return None
    found = [value for name, value in values if name == header]
    if header == "x-frame-options" and _FRAMING.search(response_head):
        return None
    if header == "x-content-type-options":
        return "nosniff" not in found
    return not found


def _of_the_headers(alert_ref: str, param: str | None, head: str) -> Check | None:
    absent = is_absent(alert_ref, param, head)
    if absent is not None:
        return Check.ABSENT if absent else Check.PRESENT
    rule, headers = alert_ref.partition("-")[0], _headers(head)
    if any(name in _LEAKS.get(rule, ()) for name, _ in headers):
        return Check.SENT
    if rule == _ANY_ORIGIN and ("access-control-allow-origin", "*") in headers:
        return Check.SENT
    servers = [value for name, value in headers if name == "server"]
    if alert_ref == _SERVER_VERSION and servers:
        numbered = any(_VERSION.search(value) for value in servers)
        return Check.SENT if numbered else Check.NO_VERSION
    return None


def _markup(rule: str, kept: ExchangeExcerpts, observed: ExchangeExcerpt) -> Check | None:
    """Does a tag that was sent come back as a tag? Without one, only its place would tell."""
    headers = _headers(observed.response_head or "")
    # A browser does not run the others.
    if not any(name == "content-type" and value.startswith(_HTML) for name, value in headers):
        return None
    sent = [text for text in (kept.attack, kept.quote) if text and "<" in text]
    if any(text in (observed.response_body or "") for text in sent):
        return Check.MARKUP_RETURNED
    # What was stored may come back on another page.
    return Check.MARKUP_ENCODED if rule == _REFLECTED and observed.attack_encoded else None


def _redirection(alert_ref: str, kept: ExchangeExcerpts, observed: ExchangeExcerpt) -> Check | None:
    places = [v for name, v in _headers(observed.response_head or "") if name == "location"]
    if len(places) != 1:
        return None
    # As a browser reads it: these are all `//host`, and no path of this site.
    place = re.sub(r"[\x00-\x20]", "", places[0]).replace("\\", "/")
    place = re.sub(r"^(https?:)/*", r"\1//", re.sub(r"^//+", "//", place))
    own = _host(kept.url)
    target = _host(place) if _ABSOLUTE.match(place) else own
    followed = observed.status_code is not None and 300 <= observed.status_code < 400
    if target is None or not followed:
        return None
    if target == own:
        # The other alerts of the rule are about the page.
        return Check.STAYS_IN if alert_ref == _BY_LOCATION else None
    return Check.LEADS_OUT if target in _hosts((kept.attack, kept.quote)) else None


def _effect(kept: ExchangeExcerpts, observed: ExchangeExcerpt) -> Check | None:
    """These rules looked for it in the answer before the attack."""
    before = _of(kept, ExchangeKind.ORIGINAL)
    told = kept.quote and not is_a_status(kept.quote) and kept.quote not in (kept.attack or "")
    if not (told and observed.quote_in_response) or (before and before.quote_in_response):
        return None
    return Check.QUOTE_RETURNED


def _of(kept: ExchangeExcerpts, kind: ExchangeKind) -> ExchangeExcerpt | None:
    return next((one for one in kept.items if one.kind is kind and one.intact), None)


def _headers(head: str) -> list[tuple[str, str]]:
    lines = [line.partition(":") for line in head.splitlines()[1:]]
    return [(name.strip().casefold(), value.strip().casefold()) for name, _, value in lines]


def _hosts(texts: Iterable[str | None]) -> set[str | None]:
    return {_host(f"//{host}") for text in texts for host in _HOST.findall(text or "")} - {None}


def _host(url: str) -> str | None:
    try:
        return urlsplit(url).hostname
    except ValueError:
        # What is hidden, such as `[REDACTED].example.org`, cannot be compared.
        return None
