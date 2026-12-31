"""Findings, to read only: the scans and the imports write them.

backend-next checks the user first, and says which targets the user can read.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.core.database import SessionDep
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.core.security import ProjectDep
from app.modules.findings import evidence, queries
from app.modules.findings.schemas import (
    EvidencePageOut,
    FindingDetailOut,
    FindingFilters,
    FindingRowPageOut,
    FindingsSearchIn,
    FindingStatsOut,
    OccurrencePageOut,
)
from app.modules.knowledge.retrieval import guidance
from app.modules.knowledge.schemas import GuidanceOut

router = APIRouter(prefix="/findings", tags=["Findings"])


@router.post("/search", summary="Search the findings of several targets. Changes nothing.")
async def search_findings(
    body: FindingsSearchIn, session: SessionDep
) -> ApiResponse[FindingRowPageOut]:
    return success(await queries.search(session, body))


@router.post("/stats", summary="Count the findings of several targets. Changes nothing.")
async def count_findings(body: FindingFilters, session: SessionDep) -> ApiResponse[FindingStatsOut]:
    return success(await queries.stats(session, body))


@router.get("/{finding_id}", summary="One finding, with the documentation of its rule.")
async def get_finding(finding_id: UUID, session: SessionDep) -> ApiResponse[FindingDetailOut]:
    """The caller checks its target before it shows it: nobody knows the project yet."""
    return success(await queries.detail(session, finding_id))


@router.get("/{finding_id}/occurrences", summary="Every alert behind a finding, newest first.")
async def list_occurrences(
    finding_id: UUID,
    session: SessionDep,
    project_id: ProjectDep,
    page: Annotated[int, Query(ge=1, le=1_000)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ApiResponse[OccurrencePageOut]:
    return success(await queries.occurrences(session, project_id, finding_id, page, limit))


@router.get("/{finding_id}/evidence", summary="What proves a finding, the most complete first.")
async def list_evidence(
    finding_id: UUID,
    session: SessionDep,
    project_id: ProjectDep,
    page: Annotated[int, Query(ge=1, le=1_000)] = 1,
    # Each may hold two messages.
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
    scan_id: Annotated[UUID | None, Query(alias="scanId")] = None,
    alert_id: Annotated[UUID | None, Query(alias="alertId")] = None,
) -> ApiResponse[EvidencePageOut]:
    return success(
        await evidence.search(session, project_id, finding_id, page, limit, scan_id, alert_id)
    )


@router.get("/{finding_id}/guidance", summary="What OWASP and MITRE say about it.")
async def get_guidance(
    finding_id: UUID, session: SessionDep, project_id: ProjectDep, resources: ResourcesDep
) -> ApiResponse[GuidanceOut]:
    return success(await guidance(session, resources, project_id, finding_id))
