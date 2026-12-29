"""What a person approves, and what a workflow gets."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.context.contracts import DataClassification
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
    # Fixed: that of the text that a person reviewed. Another text is refused.
    # None: dynamic, its server may change it at any time, and only the source was reviewed.
    # It has no default, so that whoever approves a document says which one it is.
    sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")] | None
    # No default either: a confidential document is only read by a local model.
    classification: DataClassification


class DocumentText(ToolModel):
    # Of the text as the server sent it.
    sha256: str
    # It is the very text that a person reviewed. Never true for a dynamic document.
    reviewed: bool
    # Without its secrets.
    text: str
