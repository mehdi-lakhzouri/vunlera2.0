from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import Field

from app.ai.enums import ProviderType, UsageStatus
from app.core.config import Environment
from app.core.responses import ApiModel, Record
from app.modules.agent_harness.enums import RunStatus
from app.modules.tracing.enums import ExportError, ExportStatus, SpanKind, TraceStatus


class ActivityQuery(ApiModel):
    page: Annotated[int, Field(ge=1, le=10_000)] = 1
    limit: Annotated[int, Field(ge=1, le=100)] = 20
    status: RunStatus | None = None


class ActivityOut(ApiModel):
    """One agent run. Never what it read, wrote or asked."""

    id: UUID
    workflow: str
    workflow_version: int
    status: RunStatus
    error_code: str | None
    created_at: datetime
    finished_at: datetime | None
    executions: int = Field(description="From a start or an answer to an end or a question.")
    questions: int = Field(description="Asked to a person.")
    duration_ms: int = Field(description="Of the executions: the wait for a person is not in it.")
    calls: int = Field(description="Requests to a provider, with the retries.")
    total_tokens: int
    cost_usd: float
    incomplete: bool = Field(description="Something that happened was not recorded.")


class ActivityPageOut(ApiModel):
    items: list[ActivityOut]
    total: int


class CallOut(ApiModel):
    model: str
    provider: ProviderType
    attempt: int
    fallback_used: bool
    status: UsageStatus
    error_code: str | None
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: int | None


class SpanOut(Record):
    id: UUID
    parent_id: UUID | None = Field(description="Null: the execution itself.")
    kind: SpanKind
    name: str
    status: TraceStatus
    error_code: str | None
    started_at: datetime
    duration_ms: int
    details: dict[str, Any] = Field(description="Versions, sizes, counts and codes.")
    truncated: bool = Field(description="The details had no room for everything.")
    calls: list[CallOut]


class ExecutionOut(ApiModel):
    id: UUID = Field(description="LangSmith knows the trace under the same one.")
    attempt: int
    correlation_id: str
    status: TraceStatus
    error_code: str | None
    started_at: datetime
    ended_at: datetime | None
    dropped_spans: int
    incomplete: bool
    export_status: ExportStatus | None = Field(description="Null: the export was off.")
    export_error: ExportError | None
    export_url: str | None
    spans: list[SpanOut]


class ActivityDetailOut(ApiModel):
    activity: ActivityOut
    executions: list[ExecutionOut]


class ExportStateOut(ApiModel):
    enabled: bool
    project: str | None
    region: Literal["us", "eu"] | None
    environment: Environment
    waiting: int
    failed: int
    last_sent_at: datetime | None
    last_error: ExportError | None = Field(description="Of the last execution that was tried.")


class TracingOut(ApiModel):
    """How the runs are recorded, and whether copies leave for LangSmith. Never the key."""

    retention_days: int
    langsmith: ExportStateOut
