"""Probes. Public, so they name the dependencies and nothing else."""

from http import HTTPStatus
from typing import Literal

from fastapi import APIRouter

from app.core.exceptions import AppError, ErrorCode
from app.core.resources import DependencyStatus, ResourcesDep, is_ready
from app.core.responses import ApiModel, ApiResponse, success

router = APIRouter(prefix="/health", tags=["Health"])


class Liveness(ApiModel):
    status: Literal["ok"] = "ok"


class DependencyHealth(ApiModel):
    status: DependencyStatus


class Readiness(ApiModel):
    status: Literal["ok"] = "ok"
    details: dict[str, DependencyHealth]


@router.get("/live", summary="The process is up. Checks no dependency.")
async def live() -> ApiResponse[Liveness]:
    return success(Liveness())


@router.get("/ready", summary="PostgreSQL and Redis are reachable.")
async def ready(resources: ResourcesDep) -> ApiResponse[Readiness]:
    """Qdrant is reported when configured, but does not block: findings are read without it."""
    statuses = await resources.check()
    details = {name: DependencyHealth(status=status) for name, status in statuses.items()}
    if not is_ready(statuses):
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "A required dependency is unavailable.",
            HTTPStatus.SERVICE_UNAVAILABLE,
            {name: health.model_dump() for name, health in details.items()},
        )
    return success(Readiness(details=details))
