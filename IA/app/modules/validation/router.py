"""What the Validation Agent proposed. Internal: backend-next checks the user first."""

from uuid import UUID

from fastapi import APIRouter

from app.core.database import SessionDep
from app.core.responses import ApiResponse, success
from app.core.security import ProjectDep
from app.modules.validation.schemas import AnalysisOut
from app.modules.validation.service import analyses

router = APIRouter(prefix="/findings", tags=["Findings"])


@router.get("/{finding_id}/analyses", summary="The proposals of the agent, newest first.")
async def list_analyses(
    finding_id: UUID, session: SessionDep, project_id: ProjectDep
) -> ApiResponse[list[AnalysisOut]]:
    return success(await analyses(session, project_id, finding_id))
