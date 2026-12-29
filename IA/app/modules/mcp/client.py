"""The only code that talks to an MCP server, through the official SDK.

It asks for one resource, or for the list of them. It calls no tool, declares no capability and
answers no question of a server.
"""

import asyncio
import hashlib
from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import cast

import httpx2
from mcp import Client
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client
from mcp.shared.exceptions import ConnectionClosedError, MCPError, RequestTimeoutError
from mcp_types import INTERNAL_ERROR, INVALID_PARAMS, PaginatedRequestParams, TextResourceContents

from app.core.redaction import redact_content
from app.modules.mcp.contracts import Document, DocumentText
from app.modules.mcp.errors import McpErrorCode

# The only version that is accepted: it has no session, and no request from the server.
PROTOCOL = "2026-07-28"
# From the connection to the end of the answer.
TIMEOUT_SECONDS = 10.0
# In JSON, a character of a document takes up to six bytes.
MAX_RESPONSE_BYTES = 524_288
MAX_PAGES = 20


class McpCallError(Exception):
    """Holds nothing of the original error, which may quote the server or its address."""

    def __init__(self, code: McpErrorCode) -> None:
        super().__init__(code.value)
        self.code = code


async def read(url: str, document: Document) -> DocumentText:
    result = await _ask(url, lambda session: session.read_resource(document.uri))
    match result.contents:
        case [TextResourceContents() as found] if (
            found.uri == document.uri and found.mime_type == document.mime_type
        ):
            pass
        case _:
            raise McpCallError(McpErrorCode.MCP_INVALID_RESPONSE)
    try:
        text = found.text.encode()
    except UnicodeEncodeError:
        raise McpCallError(McpErrorCode.MCP_INVALID_RESPONSE) from None
    if len(text) > document.max_bytes:
        # Never cut: half of a document would pass for a whole one.
        raise McpCallError(McpErrorCode.MCP_TOO_LARGE)
    sha256 = hashlib.sha256(text).hexdigest()
    if document.sha256 not in {None, sha256}:
        raise McpCallError(McpErrorCode.MCP_CHANGED)
    return DocumentText(
        sha256=sha256, reviewed=document.sha256 is not None, text=redact_content(found.text)
    )


async def list_uris(url: str) -> frozenset[str]:
    """What a server says that it has. To compare with what is approved, and for nothing else."""

    async def every_page(session: ClientSession) -> frozenset[str]:
        found: set[str] = set()
        params = None
        for _ in range(MAX_PAGES):
            page = await session.list_resources(params=params)
            found.update(resource.uri for resource in page.resources)
            # An empty cursor is a cursor.
            if page.next_cursor is None:
                return frozenset(found)
            params = PaginatedRequestParams(cursor=page.next_cursor)
        raise McpCallError(McpErrorCode.MCP_TOO_LARGE)

    return await _ask(url, every_page)


async def _ask[T](url: str, question: Callable[[ClientSession], Awaitable[T]]) -> T:
    """One connection, closed at the end. A cancellation closes it at once."""
    transport = _BoundedTransport()
    try:
        async with (
            asyncio.timeout(TIMEOUT_SECONDS),
            # Without the proxies nor the `.netrc` of the machine.
            httpx2.AsyncClient(
                transport=transport,
                timeout=TIMEOUT_SECONDS,
                trust_env=False,
                headers={"Accept-Encoding": "identity"},
            ) as http,
            Client(
                streamable_http_client(url, http_client=http, keep_open_on_network_error=True),
                mode=PROTOCOL,
                cache=None,
            ) as client,
        ):
            return await question(client.session)
    except Exception as error:
        raise McpCallError(transport.problem or _code(error)) from None


def _code(error: BaseException) -> McpErrorCode:
    while isinstance(error, BaseExceptionGroup):
        error = cast("BaseExceptionGroup[BaseException]", error).exceptions[0]
    if isinstance(error, McpCallError):
        return error.code
    if isinstance(error, (TimeoutError, RequestTimeoutError)):
        return McpErrorCode.MCP_TIMEOUT
    if isinstance(error, (ConnectionClosedError, httpx2.TransportError)):
        return McpErrorCode.MCP_UNAVAILABLE
    if isinstance(error, MCPError):
        if error.code == INVALID_PARAMS:
            return McpErrorCode.MCP_NOT_FOUND
        if error.code == INTERNAL_ERROR:
            return McpErrorCode.MCP_UNAVAILABLE
    return McpErrorCode.MCP_INVALID_RESPONSE


class _BoundedTransport(httpx2.AsyncBaseTransport):
    """What the SDK leaves open: the size of an answer, the redirects and the compression."""

    def __init__(self) -> None:
        self._http = httpx2.AsyncHTTPTransport()
        # The SDK turns our errors into its own.
        self.problem: McpErrorCode | None = None

    async def handle_async_request(self, request: httpx2.Request) -> httpx2.Response:
        if request.method != "POST":
            # The SDK would resume a stream that was cut.
            raise httpx2.UnsupportedProtocol("Only POST is used.")
        response = await self._http.handle_async_request(request)
        # A small compressed answer may hold a huge one.
        encoded = response.headers.get("content-encoding", "identity") != "identity"
        if encoded or 300 <= response.status_code < 400:
            await response.aclose()
            raise self.refuse(McpErrorCode.MCP_INVALID_RESPONSE)
        assert isinstance(response.stream, httpx2.AsyncByteStream)  # noqa: S101
        response.stream = _BoundedStream(response.stream, self)
        return response

    def refuse(self, code: McpErrorCode) -> httpx2.StreamError:
        self.problem = code
        return httpx2.StreamError(code.value)

    async def aclose(self) -> None:
        await self._http.aclose()


class _BoundedStream(httpx2.AsyncByteStream):
    def __init__(self, stream: httpx2.AsyncByteStream, transport: _BoundedTransport) -> None:
        self._stream = stream
        self._transport = transport

    async def __aiter__(self) -> AsyncGenerator[bytes]:
        size = 0
        async for chunk in self._stream:
            size += len(chunk)
            if size > MAX_RESPONSE_BYTES:
                raise self._transport.refuse(McpErrorCode.MCP_TOO_LARGE)
            yield chunk

    async def aclose(self) -> None:
        await self._stream.aclose()
