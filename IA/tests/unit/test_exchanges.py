"""What is kept of a request and of its answer."""

import json
from time import perf_counter

import pytest

from app.core.redaction import redact_content
from app.integrations.zap.history import Exchange
from app.modules.scans.exchanges import keep, mask_body, requested_url, whole

APP = "http://app.lab:3000"
JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl"
HTML = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n"


def exchange(
    body: str = "", head: str = HTML, request: str = "", request_body: str = ""
) -> Exchange:
    return Exchange(
        request_head=f"GET {APP}/a?q=1 HTTP/1.1\r\nHost: app.lab:3000\r\n{request}\r\n",
        response_head=head,
        response_body=body,
        request_body=request_body,
    )


def test_an_exchange_stays_readable():
    kept = keep(
        Exchange(
            request_head=f"POST {APP}/items?page=2 HTTP/1.1\r\nContent-Type: application/json\r\n",
            request_body='{"name": "<script>", "quantity": 2}',
            response_head="HTTP/1.1 500 Internal Server Error\r\nServer: Express\r\n\r\n",
            response_body="SQLITE_ERROR: near '<script>': syntax error",
        )
    )
    assert kept.request_head == (
        f"POST {APP}/items?page=2 HTTP/1.1\nContent-Type: application/json"
    )
    assert kept.request_body == '{"name": "<script>", "quantity": 2}'
    assert (kept.status_code, kept.response_length, kept.truncated) == (500, 43, False)
    assert kept.response_head == "HTTP/1.1 500 Internal Server Error\nServer: Express"
    assert kept.response_body == "SQLITE_ERROR: near '<script>': syntax error"


@pytest.mark.parametrize(
    ("line", "kept"),
    [
        ("Cookie: sid=abc; theme=dark", "Cookie: sid=***; theme=***"),
        ("Cookie: abc", "Cookie: ***"),
        ("Authorization: Bearer abc", "Authorization: Bearer ***"),
        ("Authorization: abc def", "Authorization: ***"),
        ("Proxy-Authorization: Basic YTpi", "Proxy-Authorization: Basic ***"),
        ("X-Api-Key: abc", "X-Api-Key: ***"),
        ("X-CSRF-Token: abc", "X-CSRF-Token: ***"),
        ("X-Auth: abc", "X-Auth: ***"),
        (f"Referer: {APP}/a?token=abc&b=1", f"Referer: {APP}/a?token=***&b=1"),
        (f"X-Forwarded: {JWT}", "X-Forwarded: [REDACTED]"),
        ("Accept: text/html, */*", "Accept: text/html, */*"),
    ],
)
def test_the_headers_of_a_request(line, kept):
    assert keep(exchange(request=f"{line}\r\n")).request_head.split("\n")[2] == kept


@pytest.mark.parametrize(
    ("line", "kept"),
    [
        # What the rules about cookies, frames, scripts and origins look at.
        (
            "Set-Cookie: sid=abc; Path=/; HttpOnly; SameSite=Lax",
            "Set-Cookie: sid=***; Path=/; HttpOnly; SameSite=Lax",
        ),
        ("Set-Cookie: sid=abc", "Set-Cookie: sid=***"),
        ("Content-Security-Policy: default-src 'self'",) * 2,
        ("Access-Control-Allow-Credentials: true",) * 2,
        ("Access-Control-Allow-Headers: Authorization, X-Token",) * 2,
        ('WWW-Authenticate: Digest realm="lab"',) * 2,
        ("Location: /reset?code=abc", "Location: /reset?code=***"),
    ],
)
def test_the_headers_of_an_answer(line, kept):
    head = keep(exchange(head=f"HTTP/1.1 200 OK\r\n{line}\r\n\r\n")).response_head
    assert head
    assert head.split("\n")[1] == kept


@pytest.mark.parametrize(
    "body",
    [
        '{"password": "SECRET"}',
        '{"authentication": {"token": "SECRET", "id": 1}}',
        '{"sessionId":"SECRET"}',
        '{"secret":"a \\" SECRET"}',
        "{'apiKey': 'SECRET'}",
        'var csrfToken = "SECRET";',
        "<div data-token='SECRET'>",
        "user=bob&password=SECRET&next=/",
        "user[password]=SECRET",
        '<input type="hidden" name="csrf" value="SECRET">',
        '<input value="SECRET" type="password">',
        "<input name=user_token value=SECRET>",
        '<meta name="csrf-token" content="SECRET">',
        "<Password>SECRET</Password>",
        '--x\r\nContent-Disposition: form-data; name="password"\r\n\r\nSECRET\r\n--x--',
    ],
)
def test_a_body_loses_its_secrets(body):
    # A short word, that nothing betrays but its name.
    secret = "hunter"
    kept = keep(exchange(body.replace("SECRET", secret), request_body=body))
    assert kept.response_body
    assert secret not in kept.response_body
    assert kept.request_body
    assert "SECRET" not in kept.request_body


def test_numbers_that_are_secrets():
    body = keep(exchange('{"otp": 123456, "phone": 5550100, "quantity": 12}')).response_body
    assert body == '{"otp": ***, "phone": ***, "quantity": 12}'


@pytest.mark.parametrize(
    "body",
    [
        '{"status": "error", "statusCode": 500, "author": "Bob", "sidebar": "left"}',
        '<div class="card auth-form" id="design"><p>Reset your password: here</p></div>',
        '<input type="text" name="search" value="<script>alert(1)</script>">',
        "You have an error in your SQL syntax near ''' at line 1",
        "root:x:0:0:root:/root:/bin/bash",
        # Where a page sends its reader, however long.
        '<a href="/rest/products/1/reviews/latest">',
        'fetch("http://app.lab:3000/api/v1/users/42/orders")',
        "see http://app.lab/api/v1/users/0b9c2f0e-1a2b-4c3d-8e4f-a5b6c7d8e9f0",
    ],
)
def test_a_body_stays_useful(body):
    assert keep(exchange(body)).response_body == body


@pytest.mark.parametrize(
    "secret",
    [
        "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY12",
        "/9j4AAQSkZJRgABAQ/EASABIAAD2wBDAAgGBgcGBQ",
        "/reset/0123456789abcdef0123456789abcdef",
        "3000/a1/Ab1cdefghijklmnopqrstuvwxyz",
    ],
)
def test_a_path_does_not_hide_a_secret(secret):
    body = keep(exchange(f"it is {secret} here")).response_body
    assert body
    assert secret.rpartition("/")[2] not in body


def test_what_the_scanner_quotes_hides_the_same_as_the_page():
    page = '<form><input name="user_token" value="hunter"><p>password=hunter</p></form>'
    quote = mask_body('<input name="user_token" value="hunter">', 600)
    assert quote == '<input name="user_token" value="***">'
    assert quote in (keep(exchange(page)).response_body or "")


@pytest.mark.parametrize(
    "text",
    [
        "-bob@app.lab",
        "x-eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0",
        "-postgres://bob:hunter@db",
        "1http://bob:hunter@db",
        "x" * 200 + "@app.lab",
    ],
)
def test_a_secret_is_hidden_wherever_its_word_starts(text):
    told = redact_content(f"a {text} b")
    assert not any(secret in told for secret in ("bob@", "eyJ", "hunter", "x@"))


def test_the_account_that_was_signed_in_is_nowhere():
    password = 'p&ss "w0rd"/é'
    forms = [
        password,
        json.dumps(password),
        "p%26ss%20%22w0rd%22%2F%C3%A9",
        "p&amp;ss &quot;w0rd&quot;/é",
    ]
    text = " | ".join(forms)
    sent = Exchange(
        request_head=f"GET {APP}/a?x={forms[2]} HTTP/1.1\r\nX-Echo: {password}\r\n",
        request_body=text,
        response_head=HTML.replace("text/html\r\n", f"text/html\r\nX-Echo: {password}\r\n"),
        response_body=text,
    )
    kept = keep(sent, (password,), [password])
    for part in (kept.request_head, kept.request_body, kept.response_head, kept.response_body):
        assert part
        assert "w0rd" not in part


def test_a_page_is_whole():
    text = "<p>line</p>\n" * 2_600
    kept = keep(exchange(text))
    assert (kept.response_body, kept.truncated) == (text.strip(), False)


def test_a_long_page_keeps_its_beginning_and_what_matters():
    text = "<title>Shop</title>" + "before " * 9_000 + "<b>EVIDENCE</b>" + " after" * 9_000
    text += "ATTACK" + " end" * 9_000
    kept = keep(exchange(text), ("<b>EVIDENCE</b>", "ATTACK", "elsewhere", ""))
    assert kept.response_body
    assert kept.response_body.startswith("<title>Shop</title>before")
    assert "before <b>EVIDENCE</b> after" in kept.response_body
    assert "after" + "ATTACK end" in kept.response_body
    assert kept.response_body.count("characters left out …]") == 3
    assert 31_000 < len(kept.response_body) < 32_200
    assert (kept.response_length, kept.truncated) == (len(text), True)


def test_what_an_attack_changed_is_kept_of_both_answers():
    """Nothing is quoted: only the two answers together show that the attack worked."""
    before, after = "<li>menu</li>" * 6_000, "<li>footer</li>" * 6_000
    original = exchange(f"{before}<p>0 rows</p>{after}")
    attack = exchange(f"{before}<p>42 rows</p>{after}")
    for one, other, rows in ((attack, original, "42 rows"), (original, attack, "0 rows")):
        assert rows in (keep(one, ("' OR 1=1",), other=other).response_body or "")
        assert rows not in (keep(one).response_body or "")


def test_a_head_that_is_cut_says_so():
    """Its last headers may be what a rule calls missing."""
    for headers in ("X-A: b\r\n" * 2_000, f"Set-Cookie: a={'b' * 20_000}\r\n"):
        kept = keep(exchange(head=f"HTTP/1.1 200 OK\r\n{headers}X-Frame-Options: DENY\r\n\r\n"))
        assert kept.truncated
        assert kept.response_head
        assert len(kept.response_head) <= 8_000
        assert "X-Frame-Options" not in kept.response_head
        assert not whole(kept.response_head)
    assert whole(keep(exchange()).response_head or "")


@pytest.mark.parametrize("shift", range(0, 330, 30))
def test_a_secret_cut_by_the_excerpt_is_still_one(shift):
    # The name of the secret is outside of the extract, which starts 4000 before the evidence.
    secret = "correct horse battery staple"
    text = "x " * 20_000 + f'{{"password": "{secret}"}}' + " y" * (1_850 + shift // 2)
    text += "EVIDENCE" + " z" * 20_000
    body = keep(exchange(text), ("EVIDENCE",)).response_body
    assert body
    assert "EVIDENCE" in body
    assert "staple" not in body


def test_what_is_not_a_text_is_only_measured():
    image = HTML.replace("text/html", "image/png")
    kept = keep(exchange("\x89PNG\x00", head=image))
    assert (kept.response_body, kept.response_length, kept.truncated) == (None, 5, True)


@pytest.mark.parametrize("head", ["", "HTTP/1.0 0\r\n\r\n"])
def test_an_answer_that_never_came(head):
    kept = keep(exchange(head=head))
    assert (kept.status_code, kept.response_head, kept.response_body) == (None, None, None)


@pytest.mark.parametrize("head", ["", "GET", "\r\n\r\n", f"GET {APP}/a b HTTP/1.1"])
def test_a_request_that_cannot_be_read_is_refused(head):
    broken = Exchange(request_head=head)
    for read in (requested_url, keep):
        with pytest.raises(ValueError, match="unpack"):
            read(broken)


def test_everything_can_be_stored():
    kept = keep(exchange("a\x00b\ud800", request="X-A: \x00\ud800\r\n"))
    assert kept.response_body == "ab?"
    assert "\x00" not in kept.request_head
    kept.request_head.encode()


@pytest.mark.parametrize(
    "hostile",
    [
        "pass" * 50_000,
        "<input " * 30_000,
        "<token " * 30_000,
        'token="' + "\\" * 200_000,
        'name="pass"\n' + "a\n" * 90_000,
        "a-" * 90_000,
        "=" * 200_000,
        "a." * 90_000,
        "eyJ-" * 50_000,
        "x://a:" * 40_000,
        "sess-" * 50_000,
        'name="pass"' * 20_000,
        'name="pass"\n' * 20_000,
    ],
)
def test_a_hostile_answer_does_not_take_long(hostile):
    started = perf_counter()
    kept = keep(exchange(hostile, request_body=hostile, request=f"X: {hostile}\r\n"), ("pass",))
    assert perf_counter() - started < 2
    assert len(kept.request_head) <= 8_000
    assert len(kept.response_body or "") < 40_000
