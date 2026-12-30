"""The analyses of a finding by the Validation Agent.

Internal: backend-next checks the user first, and says which project it is.
"""

from http import HTTPStatus
from uuid import UUID

from fastapi import APIRouter

from app.core.database import SessionDep
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.core.security import CallerDep, ProjectDep
from app.modules.agent_harness.enums import RunError, RunStatus
from app.modules.agent_harness.router import dispatch
from app.modules.validation import requests
from app.modules.validation.rules import category_of
from app.modules.validation.schemas import AnalysesOut, AnalysisIn, AnalysisRunOut, HumanVerdict

router = APIRouter(prefix="/findings/{finding_id}/analyses", tags=["Findings"])


@router.get("", summary="Its analyses, and whether another one can start.")
async def list_analyses(
    finding_id: UUID, resources: ResourcesDep, session: SessionDep, project_id: ProjectDep
) -> ApiResponse[AnalysesOut]:
    finding = await requests.finding_of(session, project_id, finding_id)
    return success(
        AnalysesOut(
            category=category_of(finding.plugin_id),
            blocker=await requests.blocker_of(resources, finding),
            items=await requests.runs_of(session, project_id, finding_id),
        )
    )


@router.post("", summary="Start an analysis.", status_code=HTTPStatus.ACCEPTED)
async def start_analysis(
    finding_id: UUID,
    body: AnalysisIn,
    resources: ResourcesDep,
    caller: CallerDep,
    project_id: ProjectDep,
) -> ApiResponse[AnalysisRunOut]:
    async with resources.database.sessions.begin() as session:
        finding = await requests.finding_of(session, project_id, finding_id)
        blocker = await requests.blocker_of(resources, finding)
        run = await requests.start(session, caller, finding, body.id, blocker, resources.settings)
    await dispatch(resources, run, RunStatus.FAILED, error_code=RunError.NOT_QUEUED)
    return await _read(resources, project_id, finding_id, body.id)


@router.get("/{run_id}", summary="One analysis: its status, then its proposal.")
async def get_analysis(
    finding_id: UUID, run_id: UUID, session: SessionDep, project_id: ProjectDep
) -> ApiResponse[AnalysisRunOut]:
    return success(await requests.run_of(session, project_id, finding_id, run_id))


@router.post("/{run_id}/cancel", summary="Stop an analysis. Nothing it did is kept.")
async def cancel_analysis(
    finding_id: UUID,
    run_id: UUID,
    resources: ResourcesDep,
    caller: CallerDep,
    project_id: ProjectDep,
) -> ApiResponse[AnalysisRunOut]:
    async with resources.database.sessions.begin() as session:
        await requests.cancel(session, caller, finding_id, run_id)
    return await _read(resources, project_id, finding_id, run_id)


@router.post("/{run_id}/review", summary="What a person decides about a proposal. Once.")
async def review_analysis(
    finding_id: UUID,
    run_id: UUID,
    body: HumanVerdict,
    resources: ResourcesDep,
    caller: CallerDep,
    project_id: ProjectDep,
) -> ApiResponse[AnalysisRunOut]:
    async with resources.database.sessions.begin() as session:
        run = await requests.review(session, caller, finding_id, run_id, body, resources.settings)
    if run:
        # It waited for this answer: the worker writes the decision and ends the run.
        await dispatch(resources, run, RunStatus.WAITING_FOR_REVIEW, answer=None, answered_by=None)
    return await _read(resources, project_id, finding_id, run_id)


async def _read(
    resources: ResourcesDep, project_id: UUID, finding_id: UUID, run_id: UUID
) -> ApiResponse[AnalysisRunOut]:
    async with resources.database.sessions() as session:
        return success(await requests.run_of(session, project_id, finding_id, run_id))
