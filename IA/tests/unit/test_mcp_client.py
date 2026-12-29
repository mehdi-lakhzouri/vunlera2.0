"""What a server can do to us: answer what was asked, or fail."""

import asyncio
import gzip
import io
import json
import time
from typing import Any

import pytest

from app.core.config import load_settings
from app.core.logging import configure_logging
from app.modules.mcp import catalog, client
from app.modules.mcp.__main__ import check
from app.modules.mcp.catalog import Catalog
from app.modules.mcp.client import McpCallError
from tests.support.mcp_server import (
    GUIDE,
    GUIDE_TEXT,
    INJECTION,
    NOTES,
    contents,
    documentary,
    hostile,
    listing,
)

SECRET = "hunter2"
JSON = {"Content-Type": "application/json"}
STREAM = {"Content-Type": "text/event-stream"}
# Valid, and never the answer.
EVENT = b"""data: {"jsonrpc": "2.0", "method": "notifications/resources/list_changed"}\n\n"""


@pytest.fixture(scope="module")
def server():
    with documentary() as url:
        yield url


@pytest.fixture
def enemy():
    with hostile() as server:
        yield server


async def refused(url: str) -> str:
    with pytest.raises(McpCallError) as caught:
        await client.read(url, GUIDE)
    assert caught.value.__cause__ is None
    assert SECRET not in str(caught.value)
    return caught.value.code


@pytest.mark.parametrize("json_response", [True, False], ids=["json", "stream"])
async def test_a_document_is_read(json_response):
    with documentary(json_response) as url:
        assert await client.read(url, GUIDE) == GUIDE_TEXT
        assert await client.list_uris(url) == {GUIDE.uri, NOTES.uri, "docs://private"}


async def test_an_absent_document(server):
    absent = GUIDE.model_copy(update={"uri": "docs://none"})
    with pytest.raises(McpCallError) as caught:
        await client.read(server, absent)
    assert caught.value.code == "MCP_NOT_FOUND"


async def test_only_the_uri_leaves(enemy):
    enemy.reply = lambda _: contents()
    assert await client.read(enemy.url, GUIDE) == "Hello"
    [(line, request)] = enemy.requests
    assert (line, request["method"]) == ("POST /mcp", "resources/read")
    sent = request["params"]
    assert sent.pop("_meta")["io.modelcontextprotocol/clientCapabilities"] == {}
    assert sent == {"uri": GUIDE.uri}


@pytest.mark.parametrize(
    "answer",
    [
        contents(uri="docs://private"),
        contents(mimeType="text/html"),
        contents(mimeType=None),
        contents(text=None, blob="AAAA"),
        contents() | {"contents": []},
        contents() | {"contents": contents()["contents"] * 2},
        {"contents": SECRET},
        # A question, which nobody answers.
        {"resultType": "input_required", "requestState": SECRET},
        (200, {"Content-Type": "text/html"}, SECRET.encode()),
        (200, JSON, b"{"),
        (200, JSON, b"[" * 100_000),
        (202, JSON, b""),
        # An older server, such as the one of ZAP.
        {"error": {"code": -32601, "message": SECRET}},
        (404, JSON, b""),
        *((status, {"Location": f"/{SECRET}"}, b"") for status in (301, 302, 303, 307, 308)),
        (307, {"Location": "http://169.254.169.254/"}, b""),
    ],
    ids=lambda answer: str(answer)[:60],
)
async def test_an_unexpected_answer_is_refused(enemy, answer):
    enemy.reply = lambda _: answer
    assert await refused(enemy.url) == "MCP_INVALID_RESPONSE"
    assert len(enemy.requests) == 1


async def test_a_compressed_answer_is_refused(enemy):
    """Even a good one: its size is only known once it is open."""
    good = json.dumps({"jsonrpc": "2.0", "id": 1, "result": contents()}).encode()
    enemy.reply = lambda _: (200, JSON, good)
    assert await client.read(enemy.url, GUIDE)
    enemy.reply = lambda _: (200, JSON | {"Content-Encoding": "gzip"}, gzip.compress(good))
    assert await refused(enemy.url) == "MCP_INVALID_RESPONSE"


async def test_a_text_that_is_not_one(enemy):
    broken = json.dumps({"jsonrpc": "2.0", "id": 1, "result": contents("\ud800")})
    enemy.reply = lambda _: (200, JSON, broken.encode())
    assert await refused(enemy.url) == "MCP_INVALID_RESPONSE"


async def test_a_text_is_never_cut(enemy):
    # Three bytes for each character, and six in the JSON of the answer.
    enemy.reply = lambda _: contents("日" * (GUIDE.max_bytes // 3))
    assert len(await client.read(enemy.url, GUIDE)) == GUIDE.max_bytes // 3
    enemy.reply = lambda _: contents("日" * (GUIDE.max_bytes // 3 + 1))
    assert await refused(enemy.url) == "MCP_TOO_LARGE"


@pytest.mark.parametrize(
    ("headers", "start"),
    [(JSON, b'{"jsonrpc": "'), (STREAM, b"data: "), (STREAM, EVENT * 10_000)],
    ids=["json", "event", "events"],
)
async def test_a_huge_answer_is_not_read_to_its_end(enemy, headers, start):
    enemy.reply = lambda _: (200, headers, start + b"x" * 50_000_000)
    assert await refused(enemy.url) == "MCP_TOO_LARGE"


@pytest.mark.parametrize("status", [401, 403, 500, 503])
async def test_an_error_of_the_server(enemy, status):
    enemy.reply = lambda _: (status, JSON, SECRET.encode())
    assert await refused(enemy.url) == "MCP_UNAVAILABLE"


async def test_a_connection_that_is_cut(enemy):
    enemy.reply = lambda _: (200, JSON | {"Content-Length": "500"}, b'{"a')
    assert await refused(enemy.url) == "MCP_UNAVAILABLE"
    # The SDK would ask for the rest, with another request.
    enemy.reply = lambda _: (200, STREAM, b"id: 1\nretry: 1\ndata: \n\n")
    assert await refused(enemy.url) == "MCP_UNAVAILABLE"
    assert {line for line, _ in enemy.requests} == {"POST /mcp"}


async def test_no_server():
    with hostile() as gone:
        url = gone.url
    assert await refused(url) == "MCP_UNAVAILABLE"


@pytest.mark.parametrize(
    ("delay", "answer"),
    [(3, contents()), (0, (200, STREAM, b"id: 1\nretry: 9000000\ndata: \n\n"))],
    ids=["slow", "asks to wait"],
)
async def test_the_time_is_limited(enemy, monkeypatch, delay, answer):
    monkeypatch.setattr(client, "TIMEOUT_SECONDS", 0.5)
    enemy.delay, enemy.reply = delay, lambda _: answer
    started = time.monotonic()
    assert await refused(enemy.url) == "MCP_TIMEOUT"
    assert time.monotonic() - started < 2


async def test_a_cancellation_does_not_wait(enemy):
    enemy.delay, enemy.reply = 3, lambda _: contents()
    reading = asyncio.create_task(client.read(enemy.url, GUIDE))
    await asyncio.sleep(0.5)
    started = time.monotonic()
    reading.cancel()
    with pytest.raises(asyncio.CancelledError):
        await reading
    assert time.monotonic() - started < 1


async def test_an_endless_list(enemy):
    def endless(_: dict[str, Any]) -> dict[str, Any]:
        # An empty cursor is a cursor.
        return listing(f"docs://{len(enemy.requests)}", cursor="")

    enemy.reply = endless
    with pytest.raises(McpCallError) as caught:
        await client.list_uris(enemy.url)
    assert caught.value.code == "MCP_TOO_LARGE"
    assert len(enemy.requests) == client.MAX_PAGES


async def test_the_sdk_writes_nothing_in_the_logs(server, enemy):
    stream = io.StringIO()
    configure_logging(load_settings(log_level="DEBUG"), stream)
    await client.read(server, GUIDE)
    enemy.reply = lambda _: contents(SECRET)
    await client.read(enemy.url, GUIDE)
    enemy.reply = lambda _: (200, JSON, SECRET.encode())
    await refused(enemy.url)
    enemy.reply = lambda _: (307, {"Location": f"http://{SECRET}/"}, b"")
    await refused(enemy.url)
    # A notification that is wrong, then the answer.
    wrong = {"jsonrpc": "2.0", "method": "notifications/progress", "params": {"x": SECRET}}
    good = {"jsonrpc": "2.0", "id": 1, "result": contents()}
    events = "".join(f"data: {json.dumps(message)}\n\n" for message in (wrong, good))
    enemy.reply = lambda _: (200, STREAM, events.encode())
    assert await client.read(enemy.url, GUIDE) == "Hello"
    assert stream.getvalue() == ""


# The command


async def test_the_command_compares_and_approves_nothing(server, monkeypatch, capsys):
    absent = GUIDE.model_copy(update={"name": "sample.absent", "uri": "docs://none"})
    monkeypatch.setattr(catalog, "APPROVED", Catalog([GUIDE, absent]))
    assert not await check({"sample": server})
    assert capsys.readouterr().out == (
        "sample: up, 1 approved, 2 not approved\n  missing: sample.absent\n"
    )
    assert catalog.APPROVED.documents == (GUIDE, absent)

    monkeypatch.setattr(catalog, "APPROVED", Catalog([GUIDE]))
    assert await check({"sample": server})
    assert await check({})
    assert "off, no address" in capsys.readouterr().out


async def test_the_command_does_not_quote_the_server(enemy, monkeypatch, capsys):
    monkeypatch.setattr(catalog, "APPROVED", Catalog([GUIDE]))
    enemy.reply = lambda _: listing(GUIDE.uri, "docs://\x1b[31m" + INJECTION)
    assert await check({"sample": enemy.url})
    enemy.reply = lambda _: (500, JSON, SECRET.encode())
    assert not await check({"sample": enemy.url})
    out = capsys.readouterr().out
    assert out == "sample: up, 1 approved, 1 not approved\nsample: MCP_UNAVAILABLE\n"
