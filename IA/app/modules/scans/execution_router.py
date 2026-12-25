"""Starts and stops the scans, and tells what they found."""

import asyncio
from http import HTTPStatus
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.core.database import SessionDep
from app.core.exceptions import AppError, ErrorCode
from app.core.logging import get_logger
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, CountOut, success
from app.core.security import ProjectDep
from app.modules.scans import lifecycle, results, service
from app.modules.scans.enums import ScanStatus
from app.modules.scans.results import (
    AlertsQuery,
    ParentPath,
    ResourcesQuery,
    ScanAlertPageOut,
    ScanResourcePageOut,
    SiteNodeOut,
)
from app.modules.scans.router import PlaceDep, TargetFilter, belonging_to
from app.modules.scans.schemas import ScanOut, StartIn
from app.modules.scans.tables import Scan

logger = get_logger(__name__)

router = APIRouter(prefix="/scans", tags=["Scans"])


def _enqueue(scan_id: UUID) -> None:
    # Loaded on the first use: it reads the environment of the worker.
    from app.workers.tasks import run_scan  # noqa: PLC0415

    # Nothing keeps the result: the row does.
    run_scan.apply_async(args=(str(scan_id),), ignore_result=True, retry=False)


@router.post("/cancel", summary="The scope, the period or the lifecycle of the target changed.")
async def cancel_scans(
    session: SessionDep, project_id: ProjectDep, target_id: TargetFilter = None
) -> ApiResponse[CountOut]:
    count = await lifecycle.cancel(session, belonging_to(project_id, target_id))
    return success(CountOut(count=count))


@router.post("/{scan_id}/start", summary="Queue a validated scan.", status_code=HTTPStatus.ACCEPTED)
async def start_scan(
    scan_id: UUID, body: StartIn, resources: ResourcesDep, place: PlaceDep
) -> ApiResponse[ScanOut]:
    sessions = resources.database.sessions
    # Committed first: the worker may be faster than the end of this request.
    async with sessions.begin() as session:
        scan = await service.find(session, place, scan_id)
        await service.start(session, place, scan, body, resources.settings)
        await session.refresh(scan)
    try:
        await asyncio.to_thread(_enqueue, scan_id)
    except Exception as error:
        logger.warning(
            "Scan not queued", event_type="scan.not_queued", error_type=type(error).__name__
        )
        async with sessions.begin() as session:
            # Nothing happened: it can be started again.
            await lifecycle.move(
                session,
                ScanStatus.READY,
                Scan.id == scan_id,
                queued_at=None,
                started_by=None,
                authorized_until=None,
            )
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "The scan could not be queued.",
            HTTPStatus.SERVICE_UNAVAILABLE,
        ) from None
    return success(ScanOut.model_validate(scan))


@router.post("/{scan_id}/cancel", summary="Stop a scan. What it found is kept.")
async def cancel_scan(scan_id: UUID, session: SessionDep, place: PlaceDep) -> ApiResponse[ScanOut]:
    await lifecycle.close_lost(session)
    scan = await service.find(session, place, scan_id)
    await service.cancel(session, scan)
    return success(ScanOut.model_validate(scan))


@router.get("/{scan_id}/resources", summary="What the spiders found, inside the scope.")
async def list_resources(
    scan_id: UUID,
    query: Annotated[ResourcesQuery, Query()],
    session: SessionDep,
    place: PlaceDep,
) -> ApiResponse[ScanResourcePageOut]:
    await service.find(session, place, scan_id, to_change=False)
    return success(await results.search_resources(session, scan_id, query))


@router.get("/{scan_id}/site-tree", summary="One level of the tree of the resources.")
async def get_site_tree(
    scan_id: UUID,
    session: SessionDep,
    place: PlaceDep,
    parent: Annotated[ParentPath, Query(description="The path of a node. Null: the top.")] = None,
) -> ApiResponse[list[SiteNodeOut]]:
    await service.find(session, place, scan_id, to_change=False)
    return success(await results.site_tree(session, scan_id, parent))


@router.get("/{scan_id}/alerts", summary="What ZAP reported, the most serious first.")
async def list_alerts(
    scan_id: UUID,
    query: Annotated[AlertsQuery, Query()],
    session: SessionDep,
    place: PlaceDep,
) -> ApiResponse[ScanAlertPageOut]:
    await service.find(session, place, scan_id, to_change=False)
    return success(await results.search_alerts(session, scan_id, query))
