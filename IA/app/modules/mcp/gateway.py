"""The only way for a workflow to read a document of an MCP server."""

import time
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Self

from app.core.config import Settings
from app.core.database import Database
from app.core.logging import get_logger
from app.modules.agent_harness.lifecycle import require_running
from app.modules.agent_harness.tables import AgentRun
from app.modules.mcp import catalog, client
from app.modules.mcp.addresses import server_urls
from app.modules.mcp.client import McpCallError
from app.modules.mcp.contracts import Document, DocumentText
from app.modules.mcp.errors import McpError, McpErrorCode
from app.modules.tools.contracts import ToolResult
from app.modules.tools.errors import ToolError
from app.modules.tools.gateway import ToolGateway
from app.modules.tracing.enums import SpanKind
from app.modules.tracing.recorder import span

logger = get_logger(__name__)

_REASONS = {
    McpErrorCode.MCP_NOT_ALLOWED: "is not given to this workflow",
    McpErrorCode.MCP_UNAVAILABLE: "is on a server that does not answer, or has no address",
    McpErrorCode.MCP_TIMEOUT: "did not come in time",
    McpErrorCode.MCP_NOT_FOUND: "does not exist on its server",
    McpErrorCode.MCP_INVALID_RESPONSE: "came with an answer that is not the expected one",
    McpErrorCode.MCP_TOO_LARGE: "is too large",
    McpErrorCode.MCP_CHANGED: "is not the one that was reviewed",
}


@dataclass(slots=True)
class DocumentGateway:
    """Reads the documents that a workflow declares, among those that the code approves.

    Only the URI of the document leaves this service: nothing about the run, its project or its
    findings.
    """

    database: Database
    run: AgentRun
    allowed: frozenset[str]
    urls: Mapping[str, str]
    # A read counts as the use of a tool.
    tools: ToolGateway

    @classmethod
    def of(
        cls,
        database: Database,
        run: AgentRun,
        allowed: frozenset[str],
        settings: Settings,
        tools: ToolGateway,
    ) -> Self:
        return cls(database, run, allowed, server_urls(settings), tools)

    async def read(self, document: Document) -> ToolResult[DocumentText]:
        started = time.monotonic()
        read, problem = None, None
        try:
            with span(
                SpanKind.DOCUMENT,
                document.name,
                classification=document.classification,
                fixed=document.sha256 is not None,
            ) as reading:
                read = await self._read(document)
                reading.details |= {
                    "sha256": read.sha256,
                    "document_bytes": len(read.text.encode()),
                }
            return ToolResult(document.name, read, document.classification, sha256=read.sha256)
        except BaseException as error:
            # Also a cancellation, which is not a failure of the server.
            known = isinstance(error, (McpError, ToolError))
            problem = error.code if known else type(error).__name__
            raise
        finally:
            logger.info(
                "Document read",
                event_type="agent.document_read",
                document=document.name,
                fixed=document.sha256 is not None,
                sha256=read.sha256 if read else None,
                document_bytes=len(read.text.encode()) if read else None,
                problem=problem,
                duration_ms=round((time.monotonic() - started) * 1000),
            )

    async def _read(self, document: Document) -> DocumentText:
        # The approved one itself, not another one with its name.
        approved = any(known is document for known in catalog.APPROVED.documents)
        if not approved or document.name not in self.allowed:
            raise _error(McpErrorCode.MCP_NOT_ALLOWED, document)
        url = self.urls.get(document.server)
        if url is None:
            raise _error(McpErrorCode.MCP_UNAVAILABLE, document)
        self.tools.count(document.name)
        # Closed before the call: a slow server holds no connection to the database.
        async with self.database.sessions() as session:
            await require_running(session, self.run)
        try:
            return await client.read(url, document)
        except McpCallError as error:
            raise _error(error.code, document) from None


def _error(code: McpErrorCode, document: Document) -> McpError:
    return McpError(code, f"Document '{document.name}' {_REASONS[code]}.")
