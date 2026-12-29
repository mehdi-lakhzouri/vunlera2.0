from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import Field, StringConstraints, model_validator

from app.modules.memory.enums import MemoryStatus
from app.modules.tools.contracts import ToolModel

# In characters: a few sentences. The records hold the rest.
MAX_SUMMARY = 500
MAX_ALERTS = 5
# For one search.
MAX_MEMORIES = 8


class NewMemory(ToolModel):
    """Written by the code of a workflow. The project, the run and the person come from the run."""

    status: MemoryStatus
    summary: Annotated[
        str,
        # PostgreSQL stores no NUL.
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=MAX_SUMMARY, pattern=r"^[^\x00]*$"
        ),
    ] = Field(repr=False)
    finding_id: UUID | None = None
    alert_ids: Annotated[frozenset[UUID], Field(max_length=MAX_ALERTS)] = frozenset()

    @model_validator(mode="after")
    def _evidence_of_a_finding(self) -> Self:
        if self.alert_ids and self.finding_id is None:
            raise ValueError("the evidence belongs to a finding")
        return self


class MemoryQuery(ToolModel):
    finding_id: UUID | None = Field(
        default=None, description="Null: what is about the project as a whole."
    )


class MemoryItem(ToolModel):
    id: UUID
    status: MemoryStatus
    summary: Annotated[str, Field(max_length=MAX_SUMMARY)]
    created_at: datetime
    outdated: bool = Field(description="The finding was seen again since then.")
    alert_ids: Annotated[list[UUID], Field(max_length=MAX_ALERTS)]
    run_id: UUID
    workflow: str
    workflow_version: int


class MemoryList(ToolModel):
    items: Annotated[list[MemoryItem], Field(max_length=MAX_MEMORIES)]
    total: int = Field(description="Of those that did not expire.")
