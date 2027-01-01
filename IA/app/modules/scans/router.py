"""Scans of a target: prepared and validated here, executed by execution_router.py.

backend-next checks the user, the project, the scope and the engagement before it calls.
"""

from http import HTTPStatus
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import ColumnElement, delete, select

from app.core.database import SessionDep, save
from app.core.exceptions import conflict
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, CountOut, success
from app.core.security import CallerDep, ProjectDep
from app.modules.findings.linking import erase_findings
from app.modules.scans import lifecycle, service
from app.modules.scans.api_files import store_description
from app.modules.scans.imports import ImportIn, import_report
from app.modules.scans.schemas import (
    ApiDescriptionIn,
    ApiDescriptionOut,
    PreviewIn,
    ScanIn,
    ScanIssueOut,
    ScanListItemOut,
    ScanOptionsOut,
    ScanOut,
    ScanPageOut,
    ScanPatch,
    ScanPreviewOut,
    ScansQuery,
    ScansSearchIn,
    ValidateIn,
)
from app.modules.scans.service import Place
from app.modules.scans.tables import ApiDescription, Scan
from app.modules.validation.requests import WHY, agent_blocker

router = APIRouter(prefix="/scans", tags=["Scans"])


def _place(
    project_id: ProjectDep, caller: CallerDep, target_id: Annotated[UUID, Query(alias="targetId")]
) -> Place:
    return Place(project_id, target_id, caller.actor_id)


PlaceDep = Annotated[Place, Depends(_place)]
TargetFilter = Annotated[UUID | None, Query(alias="targetId", description="Null: all.")]


def belonging_to(
    project_id: UUID, target_id: UUID | None, table: type[Scan | ApiDescription] = Scan
) -> ColumnElement[bool]:
    which = table.project_id == project_id
    return which if target_id is None else which & (table.target_id == target_id)


@router.get("/options", summary="Types, presets, limits, and what ZAP can do.")
async def get_options(session: SessionDep, resources: ResourcesDep) -> ApiResponse[ScanOptionsOut]:
    return success(await service.options(session, resources.settings))


@router.post("/preview", summary="The effective configuration, and what is wrong with it.")
async def preview(
    body: PreviewIn, session: SessionDep, place: PlaceDep, resources: ResourcesDep
) -> ApiResponse[ScanPreviewOut]:
    result = await service.preview(session, place, body, body.scope, resources.settings)
    if body.auto_analysis and (blocker := await agent_blocker(resources)):
        # It may be fixed before the end of the scan, so it prevents nothing.
        message = f"No analysis would start after the scan. {WHY[blocker]}"
        result.notices.append(ScanIssueOut(field="autoAnalysis", message=message))
    return success(result)


@router.delete("", summary="Erase the scans, before a permanent deletion.")
async def purge(
    session: SessionDep, project_id: ProjectDep, target_id: TargetFilter = None
) -> ApiResponse[CountOut]:
    """A worker that runs one of them notices, then stops and cleans ZAP."""
    which = belonging_to(project_id, target_id)
    # Locked first: no alert can be attached to a finding in between.
    scans = (await session.scalars(select(Scan.id).where(which).with_for_update())).all()
    # The findings refer to the alerts, so they go first.
    await erase_findings(session, project_id, target_id)
    await session.execute(delete(Scan).where(Scan.id.in_(scans)))
    files = belonging_to(project_id, target_id, ApiDescription)
    await session.execute(delete(ApiDescription).where(files))
    return success(CountOut(count=len(scans)))


@router.get("", summary="Search the scans of a target, newest first.")
async def list_scans(
    query: Annotated[ScansQuery, Query()], session: SessionDep, place: PlaceDep
) -> ApiResponse[ScanPageOut]:
    await lifecycle.close_lost(session)
    return success(_page(*await service.of_target(session, place, query)))


@router.post("/search", summary="Search the scans of several targets.")
async def search_scans(body: ScansSearchIn, session: SessionDep) -> ApiResponse[ScanPageOut]:
    """Changes nothing: the body is only there for the length of the list of targets."""
    await lifecycle.close_lost(session)
    return success(_page(*await service.of_targets(session, body)))


def _page(scans: list[Scan], total: int) -> ScanPageOut:
    return ScanPageOut(items=[ScanListItemOut.model_validate(scan) for scan in scans], total=total)


@router.post("", summary="Save a draft.", status_code=HTTPStatus.CREATED)
async def create_scan(body: ScanIn, session: SessionDep, place: PlaceDep) -> ApiResponse[ScanOut]:
    scan = Scan(
        id=body.id,
        project_id=place.project_id,
        target_id=place.target_id,
        name=body.name,
        created_by=place.actor_id,
        updated_by=place.actor_id,
    )
    await service.write(session, place, scan, body)
    session.add(scan)
    await save(session, "This scan already exists.")
    return success(ScanOut.model_validate(scan))


@router.post("/import", summary="Keep the report of another ZAP.", status_code=HTTPStatus.CREATED)
async def import_scan(body: ImportIn, session: SessionDep, place: PlaceDep) -> ApiResponse[ScanOut]:
    return success(ScanOut.model_validate(await import_report(session, place, body)))


@router.post(
    "/api-descriptions",
    summary="Keep the file that describes an API, for the scans of a target.",
    status_code=HTTPStatus.CREATED,
)
async def add_api_description(
    body: ApiDescriptionIn, session: SessionDep, place: PlaceDep
) -> ApiResponse[ApiDescriptionOut]:
    """A file that no scan uses is erased after a day."""
    row = await store_description(session, place, body)
    return success(ApiDescriptionOut.model_validate(row))


@router.get("/{scan_id}", summary="One scan.")
async def get_scan(scan_id: UUID, session: SessionDep, place: PlaceDep) -> ApiResponse[ScanOut]:
    await lifecycle.close_lost(session)
    scan = await service.find(session, place, scan_id, to_change=False)
    return success(ScanOut.model_validate(scan))


@router.patch("/{scan_id}", summary="Change a draft.")
async def update_scan(
    scan_id: UUID, body: ScanPatch, session: SessionDep, place: PlaceDep
) -> ApiResponse[ScanOut]:
    scan = await service.find_draft(session, place, scan_id)
    await service.update(session, place, scan, body)
    return success(ScanOut.model_validate(scan))


@router.post("/{scan_id}/validate", summary="Freeze the configuration of a draft.")
async def validate_scan(
    scan_id: UUID, body: ValidateIn, session: SessionDep, place: PlaceDep, resources: ResourcesDep
) -> ApiResponse[ScanOut]:
    scan = await service.find_draft(session, place, scan_id)
    await service.validate(session, place, scan, body.scope, resources.settings)
    return success(ScanOut.model_validate(scan))


@router.post("/{scan_id}/archive", summary="Put a scan away.")
async def archive_scan(scan_id: UUID, session: SessionDep, place: PlaceDep) -> ApiResponse[ScanOut]:
    scan = await service.find(session, place, scan_id)
    if scan.status in lifecycle.ACTIVE:
        raise conflict("The scan is running. Cancel it first.")
    if scan.archived_at is None:
        scan.archived_at = lifecycle.utc_now()
        service.touch(scan, place)
    return success(ScanOut.model_validate(scan))
