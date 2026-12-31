from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.tracing.contracts import MAX_DETAILS_BYTES
from app.modules.tracing.enums import ExportError, ExportStatus, SpanKind, TraceStatus

_TIMESTAMP = DateTime(timezone=True)
_STATUS = Enum(TraceStatus, name="agent_trace_status")


class AgentTrace(Base):
    """One execution of an agent run: from a start or an answer to an end or a question.

    It is erased with its run, so with its project.
    """

    __tablename__ = "agent_traces"
    __table_args__ = (
        CheckConstraint("(ended_at IS NULL) = (status = 'RUNNING')", "ended"),
        CheckConstraint("(error_code IS NOT NULL) = (status = 'FAILED')", "error"),
        CheckConstraint("(exported_at IS NOT NULL) = (export_status = 'SENT')", "exported"),
        Index(
            "ix_agent_traces_pending",
            "started_at",
            postgresql_where=text("export_status = 'PENDING'"),
        ),
    )

    # In the order of time. LangSmith knows the trace under the same identifier.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    run_id: Mapped[UUID] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="CASCADE"), index=True
    )
    # Workers that took the run since a person last acted on it.
    attempt: Mapped[int] = mapped_column(SmallInteger)
    # Of the request that queued it, as in the logs of both services.
    correlation_id: Mapped[str] = mapped_column(String(64))
    status: Mapped[TraceStatus] = mapped_column(_STATUS)
    error_code: Mapped[str | None] = mapped_column(String(60))
    started_at: Mapped[datetime] = mapped_column(_TIMESTAMP, index=True)
    ended_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # Over the limit, or lost.
    dropped_spans: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # NULL: the export was off when it ended. It is never sent later.
    export_status: Mapped[ExportStatus | None] = mapped_column(
        Enum(ExportStatus, name="agent_export_status")
    )
    export_attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    # Of the last attempt.
    export_error: Mapped[ExportError | None] = mapped_column(
        Enum(ExportError, name="agent_export_error")
    )
    exported_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # Where LangSmith shows it, when the key may read the project.
    export_url: Mapped[str | None] = mapped_column(Text)


class AgentSpan(Base):
    """One operation of an execution. See `contracts.py` for what it may tell."""

    __tablename__ = "agent_spans"
    __table_args__ = (
        CheckConstraint("status <> 'RUNNING'", "ended"),
        CheckConstraint("(error_code IS NOT NULL) = (status = 'FAILED')", "error"),
        CheckConstraint(f"octet_length(details::text) <= {MAX_DETAILS_BYTES}", "size"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    trace_id: Mapped[UUID] = mapped_column(
        ForeignKey("agent_traces.id", ondelete="CASCADE"), index=True
    )
    # Another span of the same trace. NULL: the trace itself.
    parent_id: Mapped[UUID | None]
    kind: Mapped[SpanKind] = mapped_column(Enum(SpanKind, name="agent_span_kind"))
    name: Mapped[str] = mapped_column(String(100))
    status: Mapped[TraceStatus] = mapped_column(_STATUS)
    error_code: Mapped[str | None] = mapped_column(String(60))
    started_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    duration_ms: Mapped[int]
    details: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # The details had no room for everything.
    truncated: Mapped[bool]
