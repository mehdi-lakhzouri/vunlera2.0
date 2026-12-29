"""Failures of the documents. The messages never quote an address or what a server said."""

from enum import StrEnum


class McpErrorCode(StrEnum):
    # Not approved, or not given to this workflow.
    MCP_NOT_ALLOWED = "MCP_NOT_ALLOWED"
    # No address, no answer, or an HTTP error.
    MCP_UNAVAILABLE = "MCP_UNAVAILABLE"
    MCP_TIMEOUT = "MCP_TIMEOUT"
    MCP_NOT_FOUND = "MCP_NOT_FOUND"
    # Another protocol, a redirect, a question, or not the approved document.
    MCP_INVALID_RESPONSE = "MCP_INVALID_RESPONSE"
    MCP_TOO_LARGE = "MCP_TOO_LARGE"
    # Not the text that was reviewed.
    MCP_CHANGED = "MCP_CHANGED"


class McpError(Exception):
    """The message names the document or the server, and the reason."""

    def __init__(self, code: McpErrorCode, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
