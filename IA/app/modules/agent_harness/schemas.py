from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import Field

from app.core.responses import ApiModel, Record
from app.modules.agent_harness.enums import RunStatus, WorkflowName


class RunIn(ApiModel):
    id: UUID
    workflow: WorkflowName
    parameters: dict[str, Any] = Field(description="Checked by the workflow.")


class ResumeIn(ApiModel):
    review_id: str = Field(max_length=100, description="The question that is answered.")
    answer: dict[str, Any] = Field(description="Checked by the workflow, for this question.")


class ReviewOut(ApiModel):
    id: str
    kind: str
    details: dict[str, Any]


class RunOut(Record):
    id: UUID
    workflow: str
    workflow_version: int
    status: RunStatus
    review: ReviewOut | None = Field(description="What a person has to answer.")
    result: dict[str, Any] | None
    error_code: str | None
    requested_by: UUID | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
