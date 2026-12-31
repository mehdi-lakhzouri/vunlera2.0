"""Writes the traces. PostgreSQL holds them: LangSmith only ever gets a copy.

A trace never decides anything. What cannot be written is counted, and the run goes on.
"""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.context import get_context, new_context
from app.core.database import Database
from app.core.logging import get_logger
from app.modules.agent_harness.enums import RunStatus
from app.modules.agent_harness.tables import AgentRun
from app.modules.tracing.contracts import stored
from app.modules.tracing.enums import ExportStatus, TraceError, TraceStatus
from app.modules.tracing.recorder import MAX_SPANS, Recorder, Span, time_ordered_id
from app.modules.tracing.tables import AgentSpan, AgentTrace

logger = get_logger(__name__)

# A worker that is alive has ended its execution by then, once its own limit is over.
_GRACE = timedelta(minutes=5)
# Each execution adds one, and erases up to this many.
_ERASED_AT_ONCE = 100


async def start(session: AsyncSession, run: AgentRun, settings: Settings) -> Recorder:
    await forget_expired(session, settings)
    now = datetime.now(UTC)
    trace = AgentTrace(
        id=time_ordered_id(now),
        run_id=run.id,
        attempt=run.attempts,
        correlation_id=(get_context() or new_context()).correlation_id,
        status=TraceStatus.RUNNING,
        started_at=now,
    )
    session.add(trace)
    await session.flush()
    return Recorder(trace.id, MAX_SPANS)


async def asked_at(session: AsyncSession, run_id: UUID) -> datetime | None:
    """When the last question of a run was asked."""
    return await session.scalar(
        select(func.max(AgentTrace.ended_at)).where(
            AgentTrace.run_id == run_id, AgentTrace.status == TraceStatus.INTERRUPTED
        )
    )


async def flush(database: Database, recorder: Recorder) -> None:
    """After each step: a crash loses the spans of one step at most."""
    if not (spans := recorder.take()):
        return
    try:
        async with database.sessions.begin() as session:
            await _write(session, recorder, spans)
    except (SQLAlchemyError, OSError) as error:
        _lost(recorder, spans, error)


async def finish(
    session: AsyncSession,
    recorder: Recorder,
    status: TraceStatus,
    code: str | None,
    settings: Settings,
) -> None:
    """With the end of the run, in the same transaction."""
    recorder.close(status, code)
    spans = recorder.take()
    try:
        async with session.begin_nested():
            await _write(session, recorder, spans)
    except SQLAlchemyError as error:
        _lost(recorder, spans, error)
    await _end(
        session,
        settings,
        AgentTrace.id == recorder.trace_id,
        status=status,
        error_code=code,
        dropped_spans=recorder.dropped,
    )


async def abandon(session: AsyncSession, run_id: UUID, settings: Settings) -> None:
    """For the worker that holds the lock of the run: whoever had it before is dead."""
    await _end_lost(session, settings, AgentTrace.run_id == run_id)


async def recover(session: AsyncSession, settings: Settings) -> None:
    """Ends what no worker will take again, and erases what is too old."""
    over = select(AgentRun.id).where(AgentRun.status.not_in((RunStatus.QUEUED, RunStatus.RUNNING)))
    dead = datetime.now(UTC) - timedelta(seconds=settings.agent_timeout_seconds) - _GRACE
    await _end_lost(session, settings, AgentTrace.run_id.in_(over), AgentTrace.started_at < dead)
    await forget_expired(session, settings)


async def forget_expired(session: AsyncSession, settings: Settings) -> None:
    limit = datetime.now(UTC) - timedelta(days=settings.agent_trace_retention_days)
    expired = (
        select(AgentTrace.id)
        .where(AgentTrace.started_at < limit, AgentTrace.status != TraceStatus.RUNNING)
        .order_by(AgentTrace.started_at)
        .limit(_ERASED_AT_ONCE)
        .with_for_update(skip_locked=True)
    )
    await session.execute(delete(AgentTrace).where(AgentTrace.id.in_(expired)))


async def _end_lost(session: AsyncSession, settings: Settings, *where: ColumnElement[bool]) -> None:
    await _end(
        session,
        settings,
        AgentTrace.status == TraceStatus.RUNNING,
        *where,
        status=TraceStatus.FAILED,
        error_code=TraceError.WORKER_LOST,
    )


async def _end(
    session: AsyncSession, settings: Settings, *where: ColumnElement[bool], **values: Any
) -> None:
    await session.execute(
        update(AgentTrace)
        .where(*where)
        .values(
            ended_at=datetime.now(UTC),
            export_status=ExportStatus.PENDING if settings.langsmith_export else None,
            **values,
        )
        .execution_options(synchronize_session=False)
    )


async def _write(session: AsyncSession, recorder: Recorder, spans: Sequence[Span]) -> None:
    if not spans:
        return
    # Written twice, a span stays the same.
    rows = as_rows(recorder.trace_id, spans)
    await session.execute(insert(AgentSpan).values(rows).on_conflict_do_nothing())


def as_rows(trace_id: UUID, spans: Sequence[Span]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for span in spans:
        details, truncated = stored(span.kind, span.details)
        rows.append(
            {
                "id": span.id,
                "trace_id": trace_id,
                "parent_id": span.parent_id,
                "kind": span.kind,
                "name": span.name,
                "status": span.status,
                "error_code": span.error_code,
                "started_at": span.started_at,
                "duration_ms": span.duration_ms,
                "details": details,
                "truncated": truncated,
            }
        )
    return rows


def _lost(recorder: Recorder, spans: Sequence[Span], error: Exception) -> None:
    recorder.dropped += len(spans)
    logger.warning(
        "Spans not written",
        event_type="agent.spans_lost",
        spans=len(spans),
        error_type=type(error).__name__,
    )
