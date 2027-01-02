"""What the code sees by itself in a stored answer. A wrong check would be worse than none."""

from uuid import uuid4

import pytest

from app.modules.findings.enums import ExchangeKind
from app.modules.scans.extracts import encoded
from app.modules.tools.catalog import ExchangeExcerpt, ExchangeExcerpts
from app.modules.validation.checks import checked
from app.modules.validation.enums import Check

TAG = "<scrIpt>alert(1);</scRipt>"
AS_TEXT = "&lt;scrIpt&gt;alert(1);&lt;/scRipt&gt;"
HTML = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8"


def one(head: str = HTML, body: str | None = None, **more: object) -> ExchangeExcerpt:
    known: dict[str, object] = {
        "kind": ExchangeKind.OBSERVED,
        "request_head": "GET /a HTTP/1.1",
        "request_body": None,
        "status_code": int(head.split()[1]),
        "duration_ms": None,
        "response_head": head,
        "response_head_whole": True,
        "response_body": body,
        "response_body_whole": True,
        "quote_in_response": False,
        "attack_encoded": False,
        "intact": True,
    }
    return ExchangeExcerpt.model_validate(known | more)


def seen(
    rule: str,
    *items: ExchangeExcerpt,
    attack: str | None = None,
    quote: str | None = None,
    url: str = "https://shop.example/a",
) -> Check | None:
    kept = ExchangeExcerpts.model_construct(
        alert_id=uuid4(), url=url, attack=attack, quote=quote, items=[*items]
    )
    return checked(rule, None, kept)


# Headers


@pytest.mark.parametrize(
    ("rule", "header", "check"),
    [
        ("10021", "Server: x", Check.ABSENT),
        ("10021", "X-Content-Type-Options: nosniff", Check.PRESENT),
        ("10036-2", "Server: nginx/1.18.0", Check.SENT),
        ("10036-2", "Server: nginx", Check.NO_VERSION),
        # The other alert of the rule is about the name of the product.
        ("10036-1", "Server: nginx", None),
        ("10036-2", "Via: 1.1 proxy", None),
        ("10037", "X-Powered-By: Express", Check.SENT),
        ("10061", "X-AspNet-Version: 4.0.30319", Check.SENT),
        ("10037", "Server: x", None),
        ("10098", "Access-Control-Allow-Origin: *", Check.SENT),
        ("10098", "Access-Control-Allow-Origin: https://partner.example", None),
        # To read a policy is for the model.
        ("10055-6", "Content-Security-Policy: style-src 'unsafe-inline'", None),
    ],
)
def test_a_header_is_read(rule, header, check):
    assert seen(rule, one(f"{HTML}\r\n{header}")) is check
    # A header may be missing here only, or be another one.
    assert seen(rule, one(f"{HTML}\r\n{header}", response_head_whole=False)) is None
    assert seen(rule, one(f"{HTML}\r\n{header}", intact=False)) is None
    assert seen(rule, one(f"{HTML}\r\n{header}", kind=ExchangeKind.ORIGINAL)) is None


# Tags


@pytest.mark.parametrize(
    "page", [AS_TEXT, AS_TEXT.upper(), "&#60;scrIpt&#x3e;alert(1);&#060;/scRipt&gt;"]
)
def test_tags_that_are_only_text(page):
    assert encoded(f"<script src='a.js'></script><p>{page}</p>", TAG) == page


@pytest.mark.parametrize(
    "page",
    [
        # Once as text, and once as it was sent.
        f"<p>{AS_TEXT}</p><b>{TAG}</b>",
        f"<p>{AS_TEXT}</p><b>{TAG.lower()}</b>",
        # A filter took a part of it, and left the tag.
        f"<p>{AS_TEXT}</p><b><scrIpt>alert(1);</b>",
        "&lt;scrIpt>alert(1);&lt;/scRipt>",
        # It is not there, or not all of it.
        "<p>alert(1);</p>",
        "&lt;scrIpt&gt;",
        "",
    ],
)
def test_tags_that_may_not_be_only_text(page):
    assert encoded(page, TAG) is None


def test_a_quote_that_is_not_encoded_may_leave_its_attribute():
    sent = f"'\"{TAG}"
    assert encoded(f"<input value='&#39;&quot;{AS_TEXT}'>", sent)
    assert encoded(f"<input value='&apos;\"{AS_TEXT}'>", sent) is None
    assert encoded(f"<input value=''&quot;{AS_TEXT}'>", sent) is None


@pytest.mark.parametrize("sent", [None, "", "javascript:alert(1);", '" onclick="alert(1)', "</p>"])
def test_what_opens_no_tag_is_not_judged(sent):
    assert encoded(f"<p>{sent}</p>", sent) is None


@pytest.mark.parametrize(
    ("rule", "answer", "check"),
    [
        ("40012", one(body=f"<p>{TAG}</p>"), Check.MARKUP_RETURNED),
        ("40014", one(body=f"<p>{TAG}</p>"), Check.MARKUP_RETURNED),
        ("40012", one(body=f"<p>{AS_TEXT}</p>", attack_encoded=True), Check.MARKUP_ENCODED),
        # What was stored may come back on another page, or the browser may write it.
        ("40014", one(body=f"<p>{AS_TEXT}</p>", attack_encoded=True), None),
        ("40026", one(body=f"<p>{AS_TEXT}</p>", attack_encoded=True), None),
        ("40012", one(body="<p>Nothing</p>"), None),
        ("40012", one(body=None), None),
        # A browser shows it, and runs nothing.
        ("40012", one("HTTP/1.1 200 OK\r\nContent-Type: application/json", f'"{TAG}"'), None),
        ("40012", one("HTTP/1.1 200 OK", TAG), None),
        ("40012", one(body=f"<p>{TAG}</p>", intact=False), None),
    ],
)
def test_tags_that_come_back(rule, answer, check):
    assert seen(rule, answer, attack=TAG) is check


def test_the_scanner_may_quote_another_tag_than_the_one_it_sent():
    page = one(body=f"<p>{TAG}</p>")
    assert seen("40012", page, attack="%3CscrIpt%3E", quote=TAG) is Check.MARKUP_RETURNED
    # An attribute or an address: where it is decides, and the model reads it.
    event = '" onMouseOver="alert(1);'
    assert seen("40012", one(body=f"<a href={event}>"), attack=event, quote=event) is None


# Redirections


def led(location: str, rule: str = "20019-1", status: int = 302, **more: str) -> Check | None:
    sent = {"attack": "https://1234.owasp.example", "quote": "https://1234.owasp.example"} | more
    return seen(rule, one(f"HTTP/1.1 {status} Found\r\nLocation: {location}"), **sent)


@pytest.mark.parametrize(
    "location",
    [
        "https://1234.owasp.example",
        "//1234.owasp.example/a",
        # As a browser reads them.
        "/\\1234.owasp.example",
        "\\\\1234.owasp.example",
        "///1234.owasp.example",
        "https:1234.owasp.example",
        "https:/\\1234.owasp.example",
        "/\t/1234.owasp.example",
        "https://shop.example@1234.owasp.example/",
        "HTTPS://1234.OWASP.example",
    ],
)
def test_a_redirection_that_leads_to_what_was_sent(location):
    assert led(location) is Check.LEADS_OUT
    assert led(location, rule="20019-3") is Check.LEADS_OUT


@pytest.mark.parametrize(
    "location",
    ["/home?ignored=1", "home", "?next=https://1234.owasp.example", "https://shop.example/b", "/"],
)
def test_a_redirection_that_stays_on_the_site(location):
    assert led(location) is Check.STAYS_IN
    # The other alerts of the rule are about the page, which was not followed.
    assert led(location, rule="20019-3") is None


@pytest.mark.parametrize(
    "location",
    [
        # Another site, that was not sent.
        "https://partner.example",
        "https://[REDACTED].owasp.example",
        "https://shop.example.evil.example",
        "javascript:alert(1)",
        "https://",
    ],
)
def test_a_redirection_that_does_not_tell(location):
    assert led(location) is None


def test_a_redirection_that_is_not_one():
    assert led("/home", status=200) is None
    twice = "HTTP/1.1 302 Found\r\nLocation: /home\r\nLocation: https://1234.owasp.example"
    assert seen("20019-1", one(twice)) is None
    assert led("https://1234.owasp.example", attack="5;URL='https://1234.owasp.example'", quote="")


# The effect of an attack


@pytest.mark.parametrize("rule", ["40018", "6-2", "40046"])
def test_what_the_attack_changed_is_in_the_answer(rule):
    found = one(quote_in_response=True)
    sent = {"attack": "/etc/passwd", "quote": "root:x:0:0"}
    assert seen(rule, found, **sent) is Check.QUOTE_RETURNED
    assert seen(rule, one(quote_in_response=False), **sent) is None
    # It was there before the attack, or it is what was sent, or a status.
    before = one(kind=ExchangeKind.ORIGINAL, quote_in_response=True)
    assert seen(rule, found, before, **sent) is None
    assert seen(rule, found, before.model_copy(update={"quote_in_response": False}), **sent)
    assert seen(rule, found, attack="x root:x:0:0", quote="root:x:0:0") is None
    assert seen(rule, found, attack="'", quote="HTTP/1.1 500 Internal Server Error") is None
    # Another rule quotes something else.
    assert seen("10202", found, **sent) is None
