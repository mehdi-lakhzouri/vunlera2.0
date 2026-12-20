"""Lets backend-next check its credentials, at startup or after a rotation."""

from fastapi import APIRouter

from app.core.responses import ApiResponse, success
from app.core.security import CallerDep, ServiceCaller

router = APIRouter(prefix="/identity", tags=["Identity"])


@router.get("", summary="Who this service sees behind the token.")
async def identity(caller: CallerDep) -> ApiResponse[ServiceCaller]:
    return success(caller)
