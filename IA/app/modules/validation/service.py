"""Keeps what the agent proposes, and reads it back."""

from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import UsageStatus
from app.ai.tables import AiModel, AiProvider, AiUsageLog
from app.core.exceptions import not_found
from app.core.logging import get_logger
from app.core.redaction import redact_content
from app.modules.agent_harness.tables import AgentRun
from app.modules.findings.tables import Finding, FindingOccurrence
from app.modules.validation.definition import AGENT
from app.modules.validation.enums import ReviewStatus
from app.modules.validation.schemas import (
    MAX_COMMENT,
    AgentVersions,
    AnalysisOut,
    Proposal,
    ValidationState,
)
from app.modules.validation.tables import FindingAnalysis

logger = get_logger(__name__)

_MAX_ANALYSES = 20


async def record(session: AsyncSession, run: AgentRun, values: Mapping[str, Any]) -> None:
    """In the transaction that ends the run, or that makes it wait for a person.

    The second time, only the decision of the person is added. A finding that is gone, or an
    evidence of another one, leaves nothing: it is logged.
    """
    state = ValidationState.model_validate(values)
    if state.proposal is None or state.verdict is None or state.termination is None:
        return
    finding_id = UUID(state.finding_id)
    if problem := await _problem(session, run, finding_id, state.proposal):
        logger.warning("Analysis not kept", event_type="validation.not_kept", reason=problem)
        return
    review, person = state.review, run.answered_by
    reviewed: dict[str, object] = {}
    if review and person:
        reviewed = {
            "reviewed_verdict": review.verdict,
            "review_comment": redact_content(review.comment)[:MAX_COMMENT]
            if review.comment
            else None,
            "reviewed_by": person,
            "reviewed_at": datetime.now(UTC),
        }
    versions = AgentVersions(
        agent=AGENT.id,
        workflow_version=run.workflow_version,
        prompt_version=AGENT.prompt_version,
        skill=state.skill,
        models=await _models(session, run.id),
    )
    row = insert(FindingAnalysis).values(
        run_id=run.id,
        finding_id=finding_id,
        category=state.category,
        proposed_verdict=state.verdict,
        termination=state.termination,
        proposal=state.proposal.model_dump(mode="json"),
        versions=versions.model_dump(mode="json"),
        **reviewed,
    )
    await session.execute(
        row.on_conflict_do_update(index_elements=["run_id"], set_=reviewed)
        if reviewed
        else row.on_conflict_do_nothing()
    )
    logger.info(
        "Analysis kept",
        event_type="validation.kept",
        verdict=state.verdict.value,
        termination=state.termination.value,
        reviewed=bool(reviewed),
    )


async def _problem(
    session: AsyncSession, run: AgentRun, finding_id: UUID, proposal: Proposal
) -> str | None:
    """Checked again where it is written, whatever the run read before."""
    found = await session.scalar(
        select(Finding.id)
        .where(Finding.id == finding_id, Finding.project_id == run.project_id)
        # It cannot disappear before the end of the transaction.
        .with_for_update(read=True, key_share=True)
    )
    if found is None:
        return "UNKNOWN_FINDING"
    cited = {one.alert_id for one in [*proposal.supporting, *proposal.contradicting]}
    known = await session.scalar(
        select(func.count()).where(
            FindingOccurrence.finding_id == finding_id, FindingOccurrence.scan_alert_id.in_(cited)
        )
    )
    return None if known == len(cited) else "UNKNOWN_EVIDENCE"


async def _models(session: AsyncSession, run_id: UUID) -> list[str]:
    """Those that answered, such as OLLAMA/qwen3.5:4b."""
    rows = await session.execute(
        select(AiProvider.provider_type, AiModel.model_identifier)
        .join(AiModel, AiModel.provider_id == AiProvider.id)
        .join(AiUsageLog, AiUsageLog.model_id == AiModel.id)
        .where(AiUsageLog.agent_run_id == run_id, AiUsageLog.status == UsageStatus.SUCCEEDED)
        .distinct()
    )
    return sorted(f"{provider.value}/{model}" for provider, model in rows)


async def analyses(session: AsyncSession, project_id: UUID, finding_id: UUID) -> list[AnalysisOut]:
    """Newest first."""
    found = await session.scalar(
        select(Finding.id).where(Finding.id == finding_id, Finding.project_id == project_id)
    )
    if found is None:
        raise not_found("Finding")
    rows = await session.execute(
        select(FindingAnalysis, AgentRun.status)
        .join(AgentRun, AgentRun.id == FindingAnalysis.run_id)
        .where(FindingAnalysis.finding_id == finding_id, AgentRun.project_id == project_id)
        .order_by(FindingAnalysis.created_at.desc(), FindingAnalysis.run_id)
        .limit(_MAX_ANALYSES)
    )
    return [_out(analysis, status) for analysis, status in rows]


def _out(analysis: FindingAnalysis, run_status: Any) -> AnalysisOut:
    # An earlier version of the agent may have written more. The history stays readable.
    proposal = Proposal.model_validate(analysis.proposal, extra="ignore")
    status = ReviewStatus.PENDING if proposal.requires_review else ReviewStatus.NOT_REQUIRED
    if analysis.reviewed_verdict:
        status = ReviewStatus.REVIEWED
    own = {
        name: getattr(analysis, name)
        for name in AnalysisOut.model_fields
        if name in FindingAnalysis.__table__.columns
    }
    told = proposal.model_dump(exclude={"memories", "consulted", "requires_review"})
    return AnalysisOut(**own, **told, run_status=run_status, review_status=status)
