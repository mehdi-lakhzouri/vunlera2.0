"""Every document that a person approved. The list is code: what a server offers adds nothing."""

from collections.abc import Iterable

from app.modules.mcp.contracts import Document
from app.modules.mcp.errors import McpError, McpErrorCode


class Catalog:
    """Checked when it is built. It never changes afterwards."""

    def __init__(self, documents: Iterable[Document]) -> None:
        self.documents = tuple(documents)
        self.servers = frozenset(document.server for document in self.documents)
        if len({document.name for document in self.documents}) < len(self.documents):
            raise McpError(McpErrorCode.MCP_NOT_ALLOWED, "Two documents have the same name.")


# Empty until a real server is reviewed: see "MCP documents" in the README.
APPROVED = Catalog(())
