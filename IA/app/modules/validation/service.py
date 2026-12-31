"""Keeps what the agent proposes, and what a person decides about it."""

from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import UsageStatus
from app.ai.tables import AiModel, AiProvider, AiUsageLog
from app.core.exceptions import conflict
from app.core.logging import get_logger
from app.core.redaction import redact_content
from app.modules.agent_harness.tables import AgentRun
from app.modules.findings.enums import FindingReviewState
from app.modules.findings.tables import Finding, FindingOccurrence
from app.modules.memory import service as memory
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.schemas import MAX_ALERTS, MAX_SUMMARY, NewMemory
from app.modules.validation.definition import AGENT
from app.modules.validation.enums import ReviewStatus, Verdict
from app.modules.validation.schemas import (
    MAX_COMMENT,
    AgentVersions,
    AnalysisOut,
    HumanVerdict,
    Proposal,
    ValidationState,
)
from app.modules.validation.tables import FindingAnalysis, FindingReview

logger = get_logger(__name__)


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
    reviewed: dict[str, object] = {}
    if state.review and run.answered_by:
        reviewed = _signed(state.review, run.answered_by)
        await _set_state(session, finding_id, state.review.verdict)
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


async def decide(session: AsyncSession, run: AgentRun, review: HumanVerdict, person: UUID) -> None:
    """About a run that ended, which is locked. One that waits for an answer goes on instead."""
    analysis = await session.get(FindingAnalysis, run.id, with_for_update=True)
    if analysis is None:
        raise conflict("This analysis proposed nothing.")
    if analysis.reviewed_verdict:
        # A decision is never replaced: the next one is about another proposal.
        raise conflict("Somebody already decided about this analysis. Start a new one.")
    for name, value in _signed(review, person).items():
        setattr(analysis, name, value)
    await _set_state(session, analysis.finding_id, review.verdict)
    # The memory of a person needs one.
    run.answered_by = person
    proposal = _proposal(analysis)
    said = decided(analysis.finding_id, analysis.proposed_verdict, proposal, review)
    await memory.keep(session, run, [said])
    logger.info("Analysis reviewed", event_type="validation.reviewed", run_id=str(run.id))


async def decide_alone(
    session: AsyncSession, finding: Finding, review: HumanVerdict, person: UUID
) -> None:
    """Without a proposal: the agent may not support the finding, or be stopped."""
    # Two people at once: the state of the finding is what the last row says.
    await session.execute(select(Finding.id).where(Finding.id == finding.id).with_for_update())
    signed = _signed(review, person)
    session.add(
        FindingReview(
            finding_id=finding.id,
            verdict=review.verdict,
            comment=signed["review_comment"],
            reviewed_by=person,
            reviewed_at=signed["reviewed_at"],
        )
    )
    await _set_state(session, finding.id, review.verdict)
    logger.info("Finding reviewed", event_type="finding.reviewed", finding_id=str(finding.id))


def _signed(review: HumanVerdict, person: UUID) -> dict[str, object]:
    comment = redact_content(review.comment)[:MAX_COMMENT] if review.comment else None
    return {
        "reviewed_verdict": review.verdict,
        "review_comment": comment,
        "reviewed_by": person,
        "reviewed_at": datetime.now(UTC),
    }


async def _set_state(session: AsyncSession, finding_id: UUID, verdict: Verdict) -> None:
    """The only thing that changes in a finding, and only for a person."""
    state = FindingReviewState(verdict.value)
    await session.execute(
        update(Finding).where(Finding.id == finding_id).values(review_state=state)
    )


def decided(
    finding_id: UUID, proposed: Verdict, proposal: Proposal, review: HumanVerdict
) -> NewMemory:
    agreed = review.verdict is proposed
    status = MemoryStatus.VALIDATED if agreed else MemoryStatus.CORRECTED
    said = f"A person decided {review.verdict}. {review.comment or ''}"
    return remembered(finding_id, status, said, proposal)


def remembered(finding_id: UUID, status: MemoryStatus, said: str, proposal: Proposal) -> NewMemory:
    said = said.strip()
    cited = [one.alert_id for one in proposal.supporting][:MAX_ALERTS]
    return NewMemory(
        status=status,
        summary=said if len(said) <= MAX_SUMMARY else f"{said[: MAX_SUMMARY - 1]}…",
        finding_id=finding_id,
        alert_ids=frozenset(cited),
    )


def _proposal(analysis: FindingAnalysis) -> Proposal:
    # An earlier version of the agent may have written more. The history stays readable.
    return Proposal.model_validate(analysis.proposal, extra="ignore")


def as_out(analysis: FindingAnalysis) -> AnalysisOut:
    proposal = _proposal(analysis)
    status = ReviewStatus.PENDING if proposal.requires_review else ReviewStatus.NOT_REQUIRED
    if analysis.reviewed_verdict:
        status = ReviewStatus.REVIEWED
    own = {
        name: getattr(analysis, name)
        for name in AnalysisOut.model_fields
        if name in FindingAnalysis.__table__.columns
    }
    told = proposal.model_dump(exclude={"memories", "requires_review"})
    return AnalysisOut(**own, **told, review_status=status)
