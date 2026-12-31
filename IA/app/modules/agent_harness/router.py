"""Agent runs. Internal: backend-next only calls the purge, when it deletes a project."""

import asyncio
from http import HTTPStatus
from typing import Any
from uuid import UUID

from fastapi import APIRouter

from app.core.database import SessionDep
from app.core.exceptions import AppError, ErrorCode
from app.core.logging import get_logger
from app.core.resources import Resources, ResourcesDep
from app.core.responses import ApiResponse, CountOut, success
from app.core.security import CallerDep, ProjectDep
from app.modules.agent_harness import lifecycle, service
from app.modules.agent_harness.enums import RunError, RunStatus
from app.modules.agent_harness.schemas import ResumeIn, RunIn, RunOut
from app.modules.agent_harness.tables import AgentRun

logger = get_logger(__name__)

router = APIRouter(prefix="/agent-runs", tags=["Agent runs"])


def _out(run: AgentRun) -> ApiResponse[RunOut]:
    out = RunOut.model_validate(run)
    if run.status is not RunStatus.WAITING_FOR_REVIEW:
        # Already answered: the worker has not read it yet.
        out = out.model_copy(update={"review": None})
    return success(out)


def _enqueue(run_id: UUID) -> None:
    # Loaded on the first use: it reads the environment of the worker.
    from app.workers.tasks import run_agent  # noqa: PLC0415

    run_agent.apply_async(args=(str(run_id),), ignore_result=True, retry=False)


def _enqueue_last(run_id: UUID) -> None:
    """Behind everything else that waits: many runs must not hold back a scan."""
    from app.workers.tasks import run_agent  # noqa: PLC0415

    # For Redis, 0 comes first and is what the other tasks have.
    run_agent.apply_async(args=(str(run_id),), ignore_result=True, retry=False, priority=9)


async def dispatch(
    resources: Resources, run: AgentRun, undo: RunStatus, *, last: bool = False, **values: Any
) -> None:
    """After the commit: the worker may be faster than the end of this request."""
    try:
        await asyncio.to_thread(_enqueue_last if last else _enqueue, run.id)
    except Exception as error:
        logger.warning(
            "Agent run not queued",
            event_type="agent.not_queued",
            run_id=str(run.id),
            error_type=type(error).__name__,
        )
        async with resources.database.sessions.begin() as session:
            queued = AgentRun.status == RunStatus.QUEUED
            await lifecycle.move(session, undo, AgentRun.id == run.id, queued, **values)
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "The agent run could not be queued.",
            HTTPStatus.SERVICE_UNAVAILABLE,
        ) from None


@router.post("", summary="Start a workflow.", status_code=HTTPStatus.ACCEPTED)
async def create_run(
    body: RunIn, resources: ResourcesDep, caller: CallerDep
) -> ApiResponse[RunOut]:
    async with resources.database.sessions.begin() as session:
        run = await service.create(session, caller, body, resources.settings)
    await dispatch(resources, run, RunStatus.FAILED, error_code=RunError.NOT_QUEUED)
    return _out(run)


@router.delete("", summary="Erase the runs of a project, before its permanent deletion.")
async def purge(session: SessionDep, project_id: ProjectDep) -> ApiResponse[CountOut]:
    return success(CountOut(count=await lifecycle.erase(session, project_id)))


@router.get("/{run_id}", summary="Its status, its question or its result.")
async def get_run(run_id: UUID, session: SessionDep, caller: CallerDep) -> ApiResponse[RunOut]:
    return _out(await service.find(session, caller, run_id))


@router.post("/{run_id}/cancel", summary="Stop a run. Nothing it did is kept.")
async def cancel_run(run_id: UUID, session: SessionDep, caller: CallerDep) -> ApiResponse[RunOut]:
    run = await service.find(session, caller, run_id)
    return _out(await service.cancel(session, run))


@router.post(
    "/{run_id}/resume",
    summary="Answer the question of a run, which goes on.",
    status_code=HTTPStatus.ACCEPTED,
)
async def resume_run(
    run_id: UUID, body: ResumeIn, resources: ResourcesDep, caller: CallerDep
) -> ApiResponse[RunOut]:
    async with resources.database.sessions.begin() as session:
        run = await service.find(session, caller, run_id)
        run = await service.answer(session, caller, run, body, resources.settings)
    await dispatch(resources, run, RunStatus.WAITING_FOR_REVIEW, answer=None, answered_by=None)
    return _out(run)
