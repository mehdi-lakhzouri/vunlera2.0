"""Sends copies of the ended traces to LangSmith. A task of its own, on a queue of its own.

It reads PostgreSQL, never a run that is going on: a slow or absent LangSmith delays no agent.
"""

import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import UsageStatus
from app.ai.tables import AiModel, AiProvider, AiUsageLog
from app.core.database import Database
from app.core.logging import get_logger
from app.core.resources import Resources
from app.modules.agent_harness.tables import AgentRun
from app.modules.tracing.enums import LOST, ExportError, ExportStatus, SpanKind, TraceStatus
from app.modules.tracing.langsmith import LangSmith, LangSmithError
from app.modules.tracing.recorder import time_ordered_id
from app.modules.tracing.tables import AgentSpan, AgentTrace

logger = get_logger(__name__)

MAX_ATTEMPTS = 5
# Then another task goes on.
_BUSY_SECONDS = 60
# Trying again at once would change nothing.
_NOT_A_MOMENT = frozenset({ExportError.KEY_REFUSED, ExportError.REJECTED})

_RUN_TYPES = {SpanKind.TOOL: "tool", SpanKind.DOCUMENT: "retriever"}
# What leaves, among what PostgreSQL keeps. Not the fingerprints of what a model read, which would
# confirm a guess about it, nor the addresses of the passages, nor a verdict.
_TOLD: Mapping[SpanKind, tuple[str, ...]] = {
    SpanKind.STEP: (
        *("iteration", "decision", "source", "refused", "termination"),
        *("calls", "tokens"),
    ),
    SpanKind.SKILL: ("version", "sha256"),
    SpanKind.TOOL: ("version", "classification", "output_bytes", "results"),
    SpanKind.DOCUMENT: ("classification", "fixed", "document_bytes"),
    SpanKind.CONTEXT: ("max_tokens", "input_tokens", "duplicates", "blocks"),
    SpanKind.MODEL: ("profile", "answer_format", "local_only"),
    SpanKind.REVIEW: ("waited_seconds",),
}


class ExportDelayedError(Exception):
    """LangSmith did not take a trace: again in a moment."""


@dataclass(frozen=True, slots=True)
class Call:
    """One request to a provider."""

    usage: AiUsageLog
    provider: str
    model: str


async def export_pending(resources: Resources) -> bool:
    """Whether some traces are left."""
    settings = resources.settings
    if not settings.langsmith_export:
        return False
    started = time.monotonic()
    sent: list[UUID] = []
    async with LangSmith(settings) as langsmith:
        try:
            while claimed := await _claim(resources.database):
                trace, runs = claimed
                for run in runs:
                    run["session_name"] = settings.langsmith_project
                    run["extra"]["metadata"]["environment"] = settings.app_env.value
                await _send(resources.database, langsmith, trace, runs)
                sent.append(trace.id)
                if time.monotonic() - started > _BUSY_SECONDS:
                    return True
        except LangSmithError as error:
            if error.code not in _NOT_A_MOMENT:
                raise ExportDelayedError(error.code.value) from None
            return error.code is ExportError.REJECTED
        finally:
            if sent and (project := await langsmith.project_url()):
                await _link(resources.database, sent, project)
    return False


async def _send(
    database: Database, langsmith: LangSmith, trace: AgentTrace, runs: list[dict[str, Any]]
) -> None:
    async def note(**values: Any) -> None:
        async with database.sessions.begin() as session:
            await session.execute(
                update(AgentTrace).where(AgentTrace.id == trace.id).values(**values)
            )

    try:
        await langsmith.send(runs)
    except LangSmithError as error:
        over = error.code is ExportError.REJECTED or trace.export_attempts >= MAX_ATTEMPTS
        status = ExportStatus.FAILED if over else ExportStatus.PENDING
        await note(export_status=status, export_error=error.code)
        logger.warning(
            "Trace not exported",
            event_type="telemetry.not_exported",
            trace_id=str(trace.id),
            attempt=trace.export_attempts,
            final=over,
            error_code=error.code.value,
        )
        raise
    await note(export_status=ExportStatus.SENT, exported_at=datetime.now(UTC), export_error=None)
    logger.info(
        "Trace exported",
        event_type="telemetry.exported",
        trace_id=str(trace.id),
        runs=len(runs),
        attempt=trace.export_attempts,
    )


async def _claim(database: Database) -> tuple[AgentTrace, list[dict[str, Any]]] | None:
    """The oldest one, with an attempt counted before it is made: a death counts too."""
    pending = AgentTrace.export_status == ExportStatus.PENDING
    async with database.sessions.begin() as session:
        await session.execute(
            update(AgentTrace)
            .where(pending, AgentTrace.export_attempts >= MAX_ATTEMPTS)
            .values(export_status=ExportStatus.FAILED, export_error=ExportError.ABANDONED)
        )
        oldest = (
            select(AgentTrace.id)
            .where(pending)
            .order_by(AgentTrace.started_at)
            .limit(1)
            .with_for_update(skip_locked=True)
            .scalar_subquery()
        )
        trace = await session.scalar(
            update(AgentTrace)
            .where(AgentTrace.id == oldest)
            .values(export_attempts=AgentTrace.export_attempts + 1)
            .returning(AgentTrace)
        )
        if trace is None:
            return None
        run = await session.get_one(AgentRun, trace.run_id)
        spans = await spans_of(session, [trace.id])
        calls = await calls_of(session, [span.id for span in spans])
    return trace, payload(run, trace, spans, calls)


async def spans_of(session: AsyncSession, traces: Sequence[UUID]) -> list[AgentSpan]:
    found = await session.scalars(
        select(AgentSpan)
        .where(AgentSpan.trace_id.in_(traces))
        .order_by(AgentSpan.started_at, AgentSpan.id)
    )
    return list(found)


async def calls_of(session: AsyncSession, spans: Sequence[UUID]) -> list[Call]:
    rows = await session.execute(
        select(AiUsageLog, AiProvider.provider_type, AiModel.model_identifier)
        .join(AiModel, AiModel.id == AiUsageLog.model_id)
        .join(AiProvider, AiProvider.id == AiUsageLog.provider_id)
        .where(AiUsageLog.agent_span_id.in_(spans))
        .order_by(AiUsageLog.created_at, AiUsageLog.attempt_number)
    )
    return [Call(usage, provider.value, model) for usage, provider, model in rows]


def payload(
    run: AgentRun, trace: AgentTrace, spans: Sequence[AgentSpan], calls: Sequence[Call]
) -> list[dict[str, Any]]:
    """The runs of LangSmith. It has no input, no output, and no message of an error."""
    # On every run: LangSmith groups the executions of one agent run with it.
    common = {"thread_id": str(run.id)}
    ended = trace.ended_at or trace.started_at
    root = _run(
        trace.id,
        run.workflow,
        "chain",
        (trace.started_at, ended),
        _error(trace.status, trace.error_code),
        common
        | {
            "workflow_version": run.workflow_version,
            "attempt": trace.attempt,
            "status": trace.status.value,
            "incomplete": is_incomplete(trace),
            "dropped_spans": trace.dropped_spans,
        },
    )
    runs = {trace.id: root}
    known = {span.id: span for span in spans}

    def place(span_id: UUID | None) -> dict[str, Any]:
        """After its parent, whose order starts its own."""
        if span_id is None or (span_id not in runs and span_id not in known):
            return root
        if span_id in runs:
            return runs[span_id]
        span = known[span_id]
        times = (span.started_at, span.started_at + timedelta(milliseconds=span.duration_ms))
        told = {name: span.details[name] for name in _TOLD[span.kind] if name in span.details}
        runs[span.id] = _run(
            span.id,
            span.name,
            _RUN_TYPES.get(span.kind, "chain"),
            times,
            _error(span.status, span.error_code),
            common
            | told
            | {
                "kind": span.kind.value,
                "status": span.status.value,
                "truncated": span.truncated,
            },
            place(span.parent_id),
        )
        return runs[span.id]

    for span in spans:
        place(span.id)
    for call in calls:
        usage = call.usage
        tokens = {
            "input_tokens": usage.input_tokens,
            "output_tokens": usage.output_tokens,
            "total_tokens": usage.input_tokens + usage.output_tokens,
            "total_cost": float(usage.estimated_cost_usd),
        }
        ended = usage.created_at + timedelta(milliseconds=usage.latency_ms or 0)
        failure = f"LLM_{usage.error_code}" if usage.error_code else None
        runs[usage.id] = _run(
            time_ordered_id(usage.created_at, usage.id),
            "model_call",
            "llm",
            (usage.created_at, ended),
            failure or (None if usage.status is UsageStatus.SUCCEEDED else "NOT_ENDED"),
            common
            | {
                "ls_provider": call.provider.lower(),
                "ls_model_name": call.model,
                "ls_model_type": "chat",
                "usage_metadata": tokens,
                "attempt": usage.attempt_number,
                "fallback_used": usage.fallback_used,
            },
            place(usage.agent_span_id),
        )
    return list(runs.values())


def is_incomplete(trace: AgentTrace) -> bool:
    """Something that happened is not in it: over the limit, or lost with its worker."""
    return trace.dropped_spans > 0 or trace.error_code in LOST


def _error(status: TraceStatus, code: str | None) -> str | None:
    return code or (status.value if status is TraceStatus.CANCELLED else None)


def _run(
    run_id: UUID,
    name: str,
    run_type: str,
    times: tuple[datetime, datetime],
    error: str | None,
    metadata: dict[str, Any],
    parent: dict[str, Any] | None = None,
) -> dict[str, Any]:
    start, end = (moment.astimezone(UTC) for moment in times)
    order = f"{start:%Y%m%dT%H%M%S%fZ}{run_id}"
    return {
        "id": str(run_id),
        "trace_id": parent["trace_id"] if parent else str(run_id),
        "parent_run_id": parent["id"] if parent else None,
        "dotted_order": f"{parent['dotted_order']}.{order}" if parent else order,
        "name": name,
        "run_type": run_type,
        "start_time": start.isoformat(),
        "end_time": end.isoformat(),
        "inputs": {},
        "outputs": {},
        "error": error,
        "extra": {"metadata": metadata},
    }


async def _link(database: Database, traces: Sequence[UUID], project: str) -> None:
    async with database.sessions.begin() as session:
        for trace_id in traces:
            await session.execute(
                update(AgentTrace)
                .where(AgentTrace.id == trace_id)
                .values(export_url=f"{project}/r/{trace_id}")
            )
