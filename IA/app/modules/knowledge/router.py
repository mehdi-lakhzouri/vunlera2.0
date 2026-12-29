"""The knowledge base. backend-next only lets an ADMIN in: findings show its extracts."""

import asyncio
from http import HTTPStatus
from uuid import UUID

from fastapi import APIRouter

from app.core.database import SessionDep
from app.core.exceptions import AppError, ErrorCode, conflict
from app.core.logging import get_logger
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.core.security import CallerDep
from app.modules.knowledge import sync
from app.modules.knowledge.schemas import KnowledgeOut
from app.modules.knowledge.state import read_state

logger = get_logger(__name__)

router = APIRouter(prefix="/knowledge", tags=["Knowledge"])

_NOT_QUEUED = "The update could not be queued."


def _enqueue(sync_id: UUID) -> None:
    # Loaded on the first use: it reads the environment of the worker.
    from app.workers.tasks import sync_knowledge  # noqa: PLC0415

    # Nothing keeps the result: the row does.
    sync_knowledge.apply_async(args=(str(sync_id),), ignore_result=True, retry=False)


@router.get("", summary="The sources, and the last update.")
async def get_knowledge(session: SessionDep) -> ApiResponse[KnowledgeOut]:
    return success(await read_state(session))


@router.post(
    "/sync", summary="Read every source again, in a worker.", status_code=HTTPStatus.ACCEPTED
)
async def start_sync(resources: ResourcesDep, caller: CallerDep) -> ApiResponse[KnowledgeOut]:
    if resources.qdrant is None:
        raise conflict("Qdrant is not configured.")
    if caller.actor_id is None:
        raise AppError(ErrorCode.FORBIDDEN, "Nobody asks for it.", HTTPStatus.FORBIDDEN)
    async with resources.database.sessions.begin() as session:
        sync_id = await sync.request(session, caller.actor_id)
    # After the commit: the worker may be faster than the end of this request.
    try:
        await asyncio.to_thread(_enqueue, sync_id)
    except Exception as error:
        logger.warning(
            "Knowledge update not queued",
            event_type="knowledge.not_queued",
            error_type=type(error).__name__,
        )
        await sync.fail(resources, sync_id, _NOT_QUEUED)
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE, _NOT_QUEUED, HTTPStatus.SERVICE_UNAVAILABLE
        ) from None
    async with resources.database.sessions() as session:
        return success(await read_state(session))
