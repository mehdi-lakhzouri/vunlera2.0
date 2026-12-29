"""What a caller may do with a run. The worker does the rest."""

from typing import Any
from uuid import UUID

from pydantic import BaseModel, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.database import save
from app.core.exceptions import AppError, ErrorCode, conflict, invalid, not_found
from app.core.security import ServiceCaller
from app.modules.agent_harness.enums import RunStatus
from app.modules.agent_harness.lifecycle import FINISHED, move
from app.modules.agent_harness.schemas import ResumeIn, RunIn
from app.modules.agent_harness.tables import AgentRun
from app.modules.agent_harness.workflows import find_workflow


async def find(session: AsyncSession, caller: ServiceCaller, run_id: UUID) -> AgentRun:
    """A run of a project is only found with a token for this project, and the reverse."""
    run = await session.get(AgentRun, run_id)
    if run is None or run.project_id != caller.project_id:
        raise not_found("Agent run")
    return run


async def create(
    session: AsyncSession, caller: ServiceCaller, body: RunIn, settings: Settings
) -> AgentRun:
    workflow = find_workflow(body.workflow, settings)
    if workflow is None:
        raise invalid("workflow", "is not available here")
    run = AgentRun(
        id=body.id,
        workflow=workflow.name,
        workflow_version=workflow.version,
        project_id=caller.project_id,
        requested_by=caller.actor_id,
        parameters=_checked(workflow.parameters, body.parameters, "parameters"),
    )
    session.add(run)
    await save(session, "This agent run already exists.")
    return run


async def cancel(session: AsyncSession, run: AgentRun) -> AgentRun:
    """At once. A worker that is busy with it stops after the current step."""
    if runs := await move(session, RunStatus.CANCELLED, AgentRun.id == run.id):
        return runs[0]
    raise conflict("This agent run has already ended.")


async def answer(
    session: AsyncSession, caller: ServiceCaller, run: AgentRun, body: ResumeIn, settings: Settings
) -> AgentRun:
    if run.status is not RunStatus.WAITING_FOR_REVIEW or run.review is None:
        ended = run.status in FINISHED
        raise conflict(f"This agent run {'has already ended' if ended else 'asks nothing'}.")
    if run.review["id"] != body.review_id:
        raise conflict("This agent run now asks something else.")
    workflow = find_workflow(run.workflow, settings)
    if workflow is None or workflow.version != run.workflow_version:
        # Refused here, so that the question stays: the worker would end the run.
        raise conflict("The workflow of this agent run has changed: cancel it.")
    runs = await move(
        session,
        RunStatus.QUEUED,
        AgentRun.id == run.id,
        # Two answers at once: the first one wins.
        AgentRun.review["id"].astext == body.review_id,
        answer=_checked(workflow.answers[run.review["kind"]], body.answer, "answer"),
        # From the token, never from the answer itself.
        answered_by=caller.actor_id,
        attempts=0,
    )
    if not runs:
        raise conflict("This agent run has just been answered.")
    return runs[0]


def _checked(model: type[BaseModel], values: dict[str, Any], where: str) -> dict[str, Any]:
    try:
        return model.model_validate(values).model_dump(mode="json")
    except ValidationError as error:
        # Same shape as a validation error of the body.
        details = [
            {"field": ".".join(map(str, (where, *item["loc"]))), "messages": [item["msg"]]}
            for item in error.errors(include_input=False, include_url=False)
        ]
        raise AppError(
            ErrorCode.VALIDATION_ERROR, "Request validation failed.", details=details
        ) from None
