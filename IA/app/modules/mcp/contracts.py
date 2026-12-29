"""What a person approves, and what a workflow gets."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.tools.contracts import ToolModel


class Document(BaseModel):
    """One resource of one MCP server. Nothing else of this server is ever read."""

    model_config = ConfigDict(frozen=True, extra="forbid", strict=True)

    name: Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$", max_length=60)]
    # A key of MCP_SERVER_URLS.
    server: Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]*$", max_length=40)]
    # Sent as it is. Without `{` or `}`, so never a template that somebody fills in.
    uri: Annotated[str, Field(pattern=r"^[a-z][a-z0-9+.-]*://[\w./:@?&=+~#-]+$", max_length=500)]
    mime_type: Literal["text/plain", "text/markdown"]
    # Of its text, in UTF-8.
    max_bytes: Annotated[int, Field(ge=1, le=65_536)]


class DocumentText(ToolModel):
    # Of the text as the server sent it, to see that a document changed since its review.
    sha256: str
    # Without its secrets.
    text: str
