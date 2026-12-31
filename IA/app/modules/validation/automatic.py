"""The analyses that a scan asks for, once it is over and its alerts have their findings."""

from uuid import UUID, uuid4

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, ErrorCode
from app.core.logging import get_logger
from app.core.resources import Resources
from app.core.security import ServiceCaller
from app.modules.agent_harness.enums import RunError, RunStatus
from app.modules.agent_harness.router import dispatch
from app.modules.findings.enums import FindingReviewState
from app.modules.findings.tables import Finding, FindingOccurrence
from app.modules.scans.enums import ScanStatus
from app.modules.scans.schemas import AutoAnalysis, ScanAnalysis
from app.modules.scans.tables import Scan, ScanAlert
from app.modules.validation import overview, requests
from app.modules.validation.enums import AnalysisState, Blocker

logger = get_logger(__name__)


async def analyse_findings(resources: Resources, scan_id: UUID) -> None:
    """The scan is stored: a failure here is logged, and somebody can still ask."""
    try:
        told = await _start_all(resources, scan_id)
    except Exception as error:
        logger.error(
            "The analyses of a scan did not start",
            event_type="validation.not_automatic",
            scan_id=str(scan_id),
            error_type=type(error).__name__,
        )
        return
    if told:
        logger.info(
            "Analyses of a scan started",
            event_type="validation.automatic",
            scan_id=str(scan_id),
            **told.model_dump(mode="json"),
        )


async def _start_all(resources: Resources, scan_id: UUID) -> ScanAnalysis | None:
    sessions = resources.database.sessions
    async with sessions() as session:
        scan = await session.get(Scan, scan_id)
        # One that was stopped or failed has only a part of the results: a person decides.
        if scan is None or scan.auto_analysis is None or scan.status is not ScanStatus.COMPLETED:
            return None
        most = AutoAnalysis.model_validate(scan.auto_analysis).max_findings
        waiting = list(await session.scalars(_to_analyse(scan_id)))
    # For the person who started the scan: backend-next checked that they may do both.
    caller = ServiceCaller(service="scan", actor_id=scan.started_by, project_id=scan.project_id)
    blocker = await requests.agent_blocker(resources) if waiting else None
    started = 0
    for finding_id in [] if blocker else waiting[:most]:
        try:
            await _start(resources, caller, scan.project_id, finding_id)
        except AppError as refusal:
            if refusal.code is ErrorCode.SERVICE_UNAVAILABLE:
                blocker = Blocker.UNAVAILABLE
                break
            # Somebody has just asked for it, or it is gone. The others may still start.
            continue
        started += 1
    told = ScanAnalysis(started=started, left=len(waiting) - started, blocker=blocker)
    async with sessions.begin() as session:
        await _tell(session, scan_id, told)
    return told


def _to_analyse(scan_id: UUID) -> Select[UUID]:
    """Neither those that were analysed already, nor those that a person decided about."""
    seen = (
        select(FindingOccurrence.finding_id)
        .join(ScanAlert, ScanAlert.id == FindingOccurrence.scan_alert_id)
        .where(ScanAlert.scan_id == scan_id)
    )
    return (
        select(Finding.id)
        .where(
            Finding.id.in_(seen),
            Finding.review_state == FindingReviewState.UNREVIEWED,
            overview.is_in(AnalysisState.NOT_ANALYSED, AnalysisState.FAILED),
        )
        .order_by(Finding.severity, Finding.confidence.desc(), Finding.title, Finding.id)
    )


async def _start(
    resources: Resources, caller: ServiceCaller, project_id: UUID, finding_id: UUID
) -> None:
    async with resources.database.sessions.begin() as session:
        finding = await requests.finding_of(session, project_id, finding_id)
        run = await requests.start(session, caller, finding, uuid4(), None, resources.settings)
    await dispatch(resources, run, RunStatus.FAILED, last=True, error_code=RunError.NOT_QUEUED)


async def _tell(session: AsyncSession, scan_id: UUID, told: ScanAnalysis) -> None:
    scan = await session.get(Scan, scan_id, with_for_update=True)
    if scan is not None:
        scan.summary = (scan.summary or {}) | {"analysis": told.model_dump(mode="json")}
