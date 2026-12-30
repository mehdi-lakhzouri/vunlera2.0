"""The activity of the agents. backend-next only lets an ADMIN in: it covers every project."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.core.database import SessionDep
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.modules.tracing import queries
from app.modules.tracing.schemas import (
    ActivityDetailOut,
    ActivityPageOut,
    ActivityQuery,
    TracingOut,
)

router = APIRouter(prefix="/agent-activity", tags=["Agent activity"])


@router.get("", summary="The runs, the most recent first.")
async def list_activity(
    session: SessionDep, query: Annotated[ActivityQuery, Query()]
) -> ApiResponse[ActivityPageOut]:
    return success(await queries.search(session, query))


@router.get("/tracing", summary="How the runs are recorded and exported.")
async def get_tracing(session: SessionDep, resources: ResourcesDep) -> ApiResponse[TracingOut]:
    return success(await queries.state(session, resources.settings))


@router.get("/{run_id}", summary="What happened in one run.")
async def get_activity(run_id: UUID, session: SessionDep) -> ApiResponse[ActivityDetailOut]:
    return success(await queries.detail(session, run_id))
