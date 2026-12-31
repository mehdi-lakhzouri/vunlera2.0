"""What a caller may do with the analyses of a finding. The worker does the rest."""

from uuid import UUID

from sqlalchemy import ColumnElement, Uuid, delete, desc, null, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.errors import LlmErrorCode
from app.ai.service import LlmService
from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.core.exceptions import conflict, invalid, not_found
from app.core.resources import Resources
from app.core.security import ServiceCaller
from app.modules.agent_harness import service as harness
from app.modules.agent_harness.enums import RunStatus, WorkflowName
from app.modules.agent_harness.lifecycle import FINISHED
from app.modules.agent_harness.schemas import ResumeIn, RunIn
from app.modules.agent_harness.tables import AgentRun
from app.modules.agent_harness.workflows import find_workflow
from app.modules.findings.tables import Finding
from app.modules.validation.definition import AGENT
from app.modules.validation.enums import Blocker
from app.modules.validation.rules import category_of
from app.modules.validation.schemas import (
    AnalysisRunOut,
    HumanVerdict,
    ReviewOut,
    ValidationParameters,
)
from app.modules.validation.service import as_out, decide, decide_alone
from app.modules.validation.tables import FindingAnalysis, FindingReview

_WORKFLOW = WorkflowName.FINDING_VALIDATION
_MOST = 20
_BLOCKERS = {
    LlmErrorCode.AI_DISABLED: Blocker.AI_DISABLED,
    LlmErrorCode.BUDGET_EXCEEDED: Blocker.BUDGET_EXCEEDED,
}
WHY = {
    Blocker.NOT_SUPPORTED: "The Validation Agent does not support this kind of finding.",
    Blocker.NO_MODEL: f"No model can serve the {AGENT.profile} profile.",
    Blocker.AI_DISABLED: "The AI policy is disabled.",
    Blocker.BUDGET_EXCEEDED: "The AI budget is used up.",
    Blocker.UNAVAILABLE: "The Validation Agent is not available here.",
}


async def finding_of(session: AsyncSession, project_id: UUID, finding_id: UUID) -> Finding:
    found = await session.get(Finding, finding_id)
    if found is None or found.project_id != project_id:
        raise not_found("Finding")
    return found


async def blocker_of(resources: Resources, finding: Finding) -> Blocker | None:
    """As things are now. A run checks them again: they may change before it starts."""
    if category_of(finding.plugin_id) is None:
        return Blocker.NOT_SUPPORTED
    return await agent_blocker(resources)


async def agent_blocker(resources: Resources) -> Blocker | None:
    """Whatever the finding."""
    settings = resources.settings
    if find_workflow(_WORKFLOW, settings) is None:
        return Blocker.UNAVAILABLE
    llm = LlmService(resources.database, CredentialCipher(settings.credential_encryption_key))
    refusal = await llm.refusal(AGENT.profile)
    return _BLOCKERS.get(refusal, Blocker.NO_MODEL) if refusal else None


async def runs_of(
    session: AsyncSession, project_id: UUID, finding_id: UUID, run_id: UUID | None = None
) -> list[AnalysisRunOut]:
    """Those that are not over, failed or were cancelled too. Newest first."""
    query = (
        select(AgentRun, FindingAnalysis)
        .outerjoin(FindingAnalysis, FindingAnalysis.run_id == AgentRun.id)
        .where(*_about(project_id, finding_id))
        .order_by(AgentRun.created_at.desc(), AgentRun.id)
        .limit(_MOST)
    )
    if run_id:
        query = query.where(AgentRun.id == run_id)
    return [_out(run, analysis, finding_id) for run, analysis in await session.execute(query)]


async def run_of(
    session: AsyncSession, project_id: UUID, finding_id: UUID, run_id: UUID
) -> AnalysisRunOut:
    if found := await runs_of(session, project_id, finding_id, run_id):
        return found[0]
    raise not_found("Analysis")


async def start(
    session: AsyncSession,
    caller: ServiceCaller,
    finding: Finding,
    run_id: UUID,
    blocker: Blocker | None,
    settings: Settings,
) -> AgentRun:
    if blocker:
        raise conflict(WHY[blocker])
    # Two requests at once: the second one waits here, then sees the run of the first one.
    await session.execute(
        select(Finding.id).where(Finding.id == finding.id).with_for_update(key_share=True)
    )
    unfinished = await session.scalar(
        select(AgentRun.status)
        .where(*_about(finding.project_id, finding.id), AgentRun.status.not_in(FINISHED))
        .limit(1)
    )
    if unfinished is RunStatus.WAITING_FOR_REVIEW:
        raise conflict("An analysis of this finding waits for your decision.")
    if unfinished:
        raise conflict("An analysis of this finding is already running.")
    parameters = ValidationParameters(finding_id=finding.id).model_dump(mode="json")
    body = RunIn(id=run_id, workflow=_WORKFLOW, parameters=parameters)
    return await harness.create(session, caller, body, settings)


async def cancel(
    session: AsyncSession, caller: ServiceCaller, finding_id: UUID, run_id: UUID
) -> None:
    """Nothing it did is kept, and neither is a proposal that waits for a person."""
    run = await _locked(session, caller, finding_id, run_id)
    await harness.cancel(session, run)
    await session.execute(delete(FindingAnalysis).where(FindingAnalysis.run_id == run.id))


async def review(
    session: AsyncSession,
    caller: ServiceCaller,
    finding_id: UUID,
    run_id: UUID,
    body: HumanVerdict,
    settings: Settings,
) -> AgentRun | None:
    """The run that has to go on with this answer, or None when all is written."""
    if caller.actor_id is None:
        raise invalid("actorId", "is needed: only a person decides")
    run = await _locked(session, caller, finding_id, run_id)
    if run.status is RunStatus.WAITING_FOR_REVIEW and run.review:
        answer = ResumeIn(review_id=run.review["id"], answer=body.model_dump(mode="json"))
        return await harness.answer(session, caller, run, answer, settings)
    if run.status not in {RunStatus.COMPLETED, RunStatus.TIMEOUT}:
        raise conflict(
            "This analysis proposed nothing."
            if run.status in FINISHED
            else "This analysis is still running."
        )
    await decide(session, run, body, caller.actor_id)
    return None


async def review_alone(
    session: AsyncSession, caller: ServiceCaller, finding: Finding, body: HumanVerdict
) -> None:
    if caller.actor_id is None:
        raise invalid("actorId", "is needed: only a person decides")
    waiting = await session.scalar(
        select(AgentRun.id)
        .where(
            *_about(finding.project_id, finding.id),
            AgentRun.status == RunStatus.WAITING_FOR_REVIEW,
        )
        .limit(1)
    )
    if waiting:
        raise conflict("An analysis of this finding waits for your decision: answer it.")
    await decide_alone(session, finding, body, caller.actor_id)


async def reviews_of(session: AsyncSession, finding_id: UUID) -> list[ReviewOut]:
    """With and without a proposal of the agent. Newest first."""
    alone = select(
        FindingReview.verdict,
        FindingReview.comment,
        FindingReview.reviewed_by,
        FindingReview.reviewed_at.label("reviewed_at"),
        null().cast(Uuid).label("analysis_id"),
    ).where(FindingReview.finding_id == finding_id)
    proposed = select(
        FindingAnalysis.reviewed_verdict,
        FindingAnalysis.review_comment,
        FindingAnalysis.reviewed_by,
        FindingAnalysis.reviewed_at,
        FindingAnalysis.run_id,
    ).where(FindingAnalysis.finding_id == finding_id, FindingAnalysis.reviewed_verdict.is_not(None))
    every = alone.union_all(proposed).order_by(desc("reviewed_at")).limit(_MOST)
    return [
        ReviewOut.model_validate(dict(row)) for row in (await session.execute(every)).mappings()
    ]


def _about(project_id: UUID, finding_id: UUID) -> tuple[ColumnElement[bool], ...]:
    return (
        AgentRun.project_id == project_id,
        AgentRun.workflow == _WORKFLOW,
        AgentRun.parameters["finding_id"].astext == str(finding_id),
    )


async def _locked(
    session: AsyncSession, caller: ServiceCaller, finding_id: UUID, run_id: UUID
) -> AgentRun:
    if caller.project_id is None:
        raise not_found("Analysis")
    found = await session.scalars(
        select(AgentRun)
        .where(AgentRun.id == run_id, *_about(caller.project_id, finding_id))
        .with_for_update()
    )
    if run := found.one_or_none():
        return run
    raise not_found("Analysis")


def _out(run: AgentRun, analysis: FindingAnalysis | None, finding_id: UUID) -> AnalysisRunOut:
    return AnalysisRunOut(
        id=run.id,
        finding_id=finding_id,
        status=run.status,
        error_code=run.error_code,
        requested_by=run.requested_by,
        created_at=run.created_at,
        started_at=run.started_at,
        finished_at=run.finished_at,
        analysis=as_out(analysis) if analysis else None,
    )
