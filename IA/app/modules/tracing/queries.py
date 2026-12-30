"""What an administrator sees of the runs."""

from collections import defaultdict
from typing import Any
from uuid import UUID

from sqlalchemy import RowMapping, Select, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import ProviderType
from app.ai.tables import AiUsageLog
from app.core.config import Settings
from app.core.exceptions import not_found
from app.modules.agent_harness.tables import AgentRun
from app.modules.tracing.enums import LOST, ExportStatus, TraceStatus
from app.modules.tracing.export import calls_of, is_incomplete, spans_of
from app.modules.tracing.schemas import (
    ActivityDetailOut,
    ActivityOut,
    ActivityPageOut,
    ActivityQuery,
    CallOut,
    ExecutionOut,
    ExportStateOut,
    SpanOut,
    TracingOut,
)
from app.modules.tracing.tables import AgentTrace


def _activities() -> Select[*tuple[Any, ...]]:
    traces = (
        select(
            func.count().label("executions"),
            func.count().filter(AgentTrace.status == TraceStatus.INTERRUPTED).label("questions"),
            func.coalesce(
                func.sum(func.extract("epoch", AgentTrace.ended_at - AgentTrace.started_at)), 0
            ).label("seconds"),
            func.coalesce(
                func.bool_or((AgentTrace.dropped_spans > 0) | AgentTrace.error_code.in_(LOST)),
                False,
            ).label("incomplete"),
        )
        .where(AgentTrace.run_id == AgentRun.id)
        .correlate(AgentRun)
        .lateral("traces")
    )
    usage = (
        select(
            func.count().label("calls"),
            func.coalesce(func.sum(AiUsageLog.total_tokens), 0).label("total_tokens"),
            func.coalesce(func.sum(AiUsageLog.estimated_cost_usd), 0).label("cost_usd"),
        )
        .where(AiUsageLog.agent_run_id == AgentRun.id)
        .correlate(AgentRun)
        .lateral("usage")
    )
    return (
        select(
            *(
                getattr(AgentRun, name)
                for name in (
                    "id",
                    "workflow",
                    "workflow_version",
                    "status",
                    "error_code",
                    "created_at",
                    "finished_at",
                )
            ),
            *traces.c,
            *usage.c,
        )
        .select_from(AgentRun)
        .join(traces, onclause=true())
        .join(usage, onclause=true())
    )


def _activity(row: RowMapping) -> ActivityOut:
    values = {name: row[name] for name in ActivityOut.model_fields if name != "duration_ms"}
    return ActivityOut(duration_ms=round(row["seconds"] * 1000), **values)


async def search(session: AsyncSession, query: ActivityQuery) -> ActivityPageOut:
    where = [AgentRun.status == query.status] if query.status else []
    total = await session.scalar(select(func.count()).select_from(AgentRun).where(*where))
    rows = await session.execute(
        _activities()
        .where(*where)
        .order_by(AgentRun.created_at.desc(), AgentRun.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    return ActivityPageOut(items=[_activity(row) for row in rows.mappings()], total=total or 0)


async def detail(session: AsyncSession, run_id: UUID) -> ActivityDetailOut:
    row = (
        (await session.execute(_activities().where(AgentRun.id == run_id))).mappings().one_or_none()
    )
    if row is None:
        raise not_found("Agent run")
    traces = list(
        await session.scalars(
            select(AgentTrace)
            .where(AgentTrace.run_id == run_id)
            .order_by(AgentTrace.started_at, AgentTrace.id)
        )
    )
    spans = await spans_of(session, [trace.id for trace in traces])
    calls: defaultdict[UUID | None, list[CallOut]] = defaultdict(list)
    for call in await calls_of(session, [span.id for span in spans]):
        usage = call.usage
        calls[usage.agent_span_id].append(
            CallOut(
                model=call.model,
                provider=ProviderType(call.provider),
                attempt=usage.attempt_number,
                fallback_used=usage.fallback_used,
                status=usage.status,
                error_code=usage.error_code,
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cost_usd=float(usage.estimated_cost_usd),
                latency_ms=usage.latency_ms,
            )
        )
    told: defaultdict[UUID, list[SpanOut]] = defaultdict(list)
    for span in spans:
        told[span.trace_id].append(
            SpanOut.model_validate(
                {name: getattr(span, name) for name in SpanOut.model_fields if name != "calls"}
                | {"calls": calls[span.id]}
            )
        )
    return ActivityDetailOut(
        activity=_activity(row),
        executions=[
            ExecutionOut(
                id=trace.id,
                attempt=trace.attempt,
                correlation_id=trace.correlation_id,
                status=trace.status,
                error_code=trace.error_code,
                started_at=trace.started_at,
                ended_at=trace.ended_at,
                dropped_spans=trace.dropped_spans,
                incomplete=is_incomplete(trace),
                export_status=trace.export_status,
                export_error=trace.export_error,
                export_url=trace.export_url,
                spans=told[trace.id],
            )
            for trace in traces
        ],
    )


async def state(session: AsyncSession, settings: Settings) -> TracingOut:
    enabled = settings.langsmith_export
    waiting, failed, sent = (
        await session.execute(
            select(
                func.count().filter(AgentTrace.export_status == ExportStatus.PENDING),
                func.count().filter(AgentTrace.export_status == ExportStatus.FAILED),
                func.max(AgentTrace.exported_at),
            )
        )
    ).one()
    last = await session.scalar(
        select(AgentTrace.export_error)
        .where(AgentTrace.export_attempts > 0)
        .order_by(AgentTrace.started_at.desc())
        .limit(1)
    )
    return TracingOut(
        retention_days=settings.agent_trace_retention_days,
        langsmith=ExportStateOut(
            enabled=enabled,
            project=settings.langsmith_project if enabled else None,
            region=settings.langsmith_region if enabled else None,
            environment=settings.app_env,
            waiting=waiting,
            failed=failed,
            last_sent_at=sent,
            last_error=last,
        ),
    )
