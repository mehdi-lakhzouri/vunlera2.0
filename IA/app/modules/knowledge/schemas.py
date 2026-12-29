from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import Field, StringConstraints

from app.core.responses import ApiModel, Record
from app.modules.knowledge.enums import (
    KnowledgeMatch,
    KnowledgeSearch,
    KnowledgeSource,
)
from app.modules.tools.contracts import ToolModel

MAX_ITEMS = 6


class SourceOut(ApiModel):
    source: KnowledgeSource
    name: str
    home_url: str
    license: str
    license_url: str
    notice: str = Field(description="To be shown with every extract.")
    version: str | None = Field(description="Null: never read.")
    synced_at: datetime | None
    passages: int
    added: int = Field(description="By the last update.")
    removed: int = Field(description="By the last update.")


class KnowledgeOut(ApiModel):
    built_at: datetime | None = Field(description="Null: there is nothing to search yet.")
    rebuild_needed: bool = Field(
        description="The embedding model is not the one that built the index."
    )
    waiting: bool = Field(description="An update waits for a worker.")
    running: bool
    done: int = Field(description="Passages of the update that runs, or of the last one.")
    total: int
    requested_at: datetime | None
    finished_at: datetime | None
    error: str | None = Field(description="Of the last update. What was there still answers.")
    sources: list[SourceOut]


class PassageOut(Record):
    id: UUID
    source: KnowledgeSource
    title: str
    headings: list[str]
    content: str = Field(description="Text with a few marks of Markdown. Never HTML.")
    url: str
    match: KnowledgeMatch


class GuidanceOut(ApiModel):
    """Extracts of public documents. Nobody wrote them for this finding."""

    built_at: datetime | None = Field(description="Null: an administrator has to update it.")
    complete: bool = Field(description="False: only the exact links could be read.")
    fix: list[PassageOut]
    weakness: list[PassageOut]
    risk: list[PassageOut]
    sources: list[SourceOut] = Field(description="Of these extracts.")


class KnowledgeQuery(ToolModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
    cwe_id: Annotated[int, Field(ge=1, le=100_000)] | None = None
    limit: Annotated[int, Field(ge=1, le=MAX_ITEMS)] = 5


class KnowledgeItem(ToolModel):
    id: UUID
    source: KnowledgeSource
    version: str
    title: str
    section: str
    content: str
    url: str
    match: KnowledgeMatch = Field(description="RELATED: close in meaning, nobody checked it.")


class KnowledgeFound(ToolModel):
    items: Annotated[list[KnowledgeItem], Field(max_length=MAX_ITEMS)]
    search: KnowledgeSearch
