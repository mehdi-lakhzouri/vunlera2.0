"""Where the findings are with the Validation Agent, read from its runs."""

from collections.abc import Collection
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, Uuid, case, cast, func, literal_column, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_harness.enums import RunStatus, WorkflowName
from app.modules.agent_harness.tables import AgentRun
from app.modules.findings.tables import Finding
from app.modules.validation.enums import AnalysisState, Verdict
from app.modules.validation.rules import SUPPORTED
from app.modules.validation.tables import FindingAnalysis

# Written as it is in the statement: DISTINCT ON and ORDER BY have to be the same text.
_OF = func.jsonb_extract_path_text(AgentRun.parameters, literal_column("'finding_id'"))

# A run that somebody stopped says nothing: the one before it still holds.
_LATEST = (
    select(
        cast(_OF, Uuid).label("finding_id"),
        AgentRun.id,
        AgentRun.status,
        FindingAnalysis.run_id.is_not(None).label("kept"),
    )
    .outerjoin(FindingAnalysis, FindingAnalysis.run_id == AgentRun.id)
    .where(
        AgentRun.workflow == WorkflowName.FINDING_VALIDATION,
        AgentRun.status != RunStatus.CANCELLED,
    )
    .ext(distinct_on(_OF))
    .order_by(_OF, AgentRun.created_at.desc(), AgentRun.id)
    .subquery("latest_run")
)
_PROPOSED = (
    select(FindingAnalysis.finding_id, FindingAnalysis.proposed_verdict)
    .ext(distinct_on(FindingAnalysis.finding_id))
    .order_by(FindingAnalysis.finding_id, FindingAnalysis.created_at.desc())
    .subquery("latest_proposal")
)
_STATE: ColumnElement[str] = case(
    (_LATEST.c.status.in_((RunStatus.QUEUED, RunStatus.RUNNING)), AnalysisState.IN_PROGRESS),
    (_LATEST.c.status == RunStatus.WAITING_FOR_REVIEW, AnalysisState.WAITING_FOR_REVIEW),
    # A proposal that nobody answered in time is still there.
    (_LATEST.c.kept, AnalysisState.ANALYSED),
    (_LATEST.c.id.is_not(None), AnalysisState.FAILED),
    (Finding.plugin_id.in_(SUPPORTED), AnalysisState.NOT_ANALYSED),
    else_=AnalysisState.NOT_SUPPORTED,
)


def is_in(*states: AnalysisState) -> ColumnElement[bool]:
    return Finding.id.in_(
        select(Finding.id)
        .outerjoin(_LATEST, _LATEST.c.finding_id == Finding.id)
        .where(_STATE.in_(states))
        # Not the one of the query around it.
        .correlate(None)
    )


def proposed(verdict: Verdict) -> ColumnElement[bool]:
    return Finding.id.in_(
        select(_PROPOSED.c.finding_id).where(_PROPOSED.c.proposed_verdict == verdict)
    )


async def of(session: AsyncSession, findings: Collection[UUID]) -> dict[UUID, dict[str, Any]]:
    rows = await session.execute(
        select(
            Finding.id,
            _STATE.label("analysis_state"),
            _LATEST.c.id.label("analysis_id"),
            _PROPOSED.c.proposed_verdict.label("ai_verdict"),
        )
        .outerjoin(_LATEST, _LATEST.c.finding_id == Finding.id)
        .outerjoin(_PROPOSED, _PROPOSED.c.finding_id == Finding.id)
        .where(Finding.id.in_(findings))
    )
    return {told.pop("id"): told for told in map(dict[str, Any], rows.mappings())}
