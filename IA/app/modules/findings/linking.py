"""Attaches the alerts of a scan to the findings of its target.

The scans, the imports and the backfill all come here. An alert that already has its
finding is left alone, so this can run again after any failure.
"""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, Text, cast, delete, exists, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.zap.enums import ZapRisk
from app.modules.agent_harness import lifecycle as agent_runs
from app.modules.agent_harness.enums import RunStatus
from app.modules.agent_harness.tables import AgentRun
from app.modules.findings.enums import FindingSource
from app.modules.findings.fingerprint import Identity, identify
from app.modules.findings.tables import Finding, FindingOccurrence
from app.modules.memory import service as memory
from app.modules.memory.tables import AgentMemory
from app.modules.scans.enums import ScanAlertConfidence
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.tables import Scan, ScanAlert

logger = get_logger(__name__)

_SEVERITIES = tuple(reversed(ZapRisk))
_CONFIDENCES = tuple(ScanAlertConfidence)


@dataclass(frozen=True, slots=True)
class Linked:
    created: int = 0
    occurrences: int = 0


def not_linked() -> ColumnElement[bool]:
    return ~exists().where(FindingOccurrence.scan_alert_id == ScanAlert.id)


async def link_scan(session: AsyncSession, scan_id: UUID) -> Linked:
    """All or nothing, with the transaction of the caller. Changes no alert."""
    # A purge waits for the end, or the scan is gone.
    scan = await session.scalar(
        select(Scan).where(Scan.id == scan_id).with_for_update(key_share=True)
    )
    if scan is None or scan.finished_at is None:
        return Linked()
    # One scan of a target at a time, so that each sees the findings of the one before.
    lock = func.pg_advisory_xact_lock(func.hashtextextended(str(scan.target_id), 0))
    await session.execute(select(lock))
    alerts = list(
        await session.scalars(select(ScanAlert).where(ScanAlert.scan_id == scan_id, not_linked()))
    )
    if not alerts:
        return Linked()

    identities = [identify(alert) for alert in alerts]
    fingerprints = {identity.fingerprint for identity in identities}
    known = {
        finding.fingerprint: finding
        for finding in await session.scalars(
            select(Finding).where(
                Finding.target_id == scan.target_id, Finding.fingerprint.in_(fingerprints)
            )
        )
    }
    created = len(fingerprints) - len(known)
    links: list[dict[str, UUID]] = []
    for alert, identity in zip(alerts, identities, strict=True):
        finding = known.get(identity.fingerprint)
        if finding is None:
            finding = _new_finding(scan, scan.finished_at, alert, identity)
            known[identity.fingerprint] = finding
            session.add(finding)
        else:
            _observe(finding, scan.finished_at, alert)
        links.append({"scan_alert_id": alert.id, "finding_id": finding.id})
    await session.flush()
    await session.execute(insert(FindingOccurrence), links)
    return Linked(created, len(links))


async def link_results(session: AsyncSession, scan_id: UUID) -> None:
    """For results that were just stored: a failure here never costs them.

    It is logged, and `backfill.py` attaches later what could not be attached now.
    """
    try:
        async with session.begin_nested():
            linked = await link_scan(session, scan_id)
    except Exception as error:
        # Its text may quote the alerts.
        logger.error(
            "The alerts have no finding yet",
            event_type="findings.not_linked",
            scan_id=str(scan_id),
            error_type=type(error).__name__,
        )
        return
    logger.info(
        "Findings updated",
        event_type="findings.linked",
        scan_id=str(scan_id),
        created=linked.created,
        occurrences=linked.occurrences,
    )


async def erase_findings(session: AsyncSession, project_id: UUID, target_id: UUID | None) -> None:
    """For the permanent deletion of a project or of a target. Nothing else erases them."""
    which = Finding.project_id == project_id
    if target_id is not None:
        which &= Finding.target_id == target_id
    # The checkpoints of a run that has not ended may quote its finding. The runs come before the
    # findings, in the order of `memory/service.py`: they may be erased at the same moment.
    read_by = AgentRun.parameters["finding_id"].astext
    await agent_runs.move(
        session,
        RunStatus.CANCELLED,
        AgentRun.project_id == project_id,
        read_by.in_(select(cast(Finding.id, Text)).where(which)),
    )
    await session.execute(select(Finding.id).where(which).order_by(Finding.id).with_for_update())
    about = AgentMemory.finding_id.in_(select(Finding.id).where(which))
    await memory.erase(session, project_id, about)
    await session.execute(delete(Finding).where(which))


def _new_finding(scan: Scan, seen_at: datetime, alert: ScanAlert, identity: Identity) -> Finding:
    return Finding(
        id=uuid4(),
        project_id=scan.project_id,
        target_id=scan.target_id,
        source=FindingSource.ZAP,
        fingerprint=identity.fingerprint,
        plugin_id=alert.plugin_id,
        alert_ref=alert.alert_ref,
        url=identity.url,
        method=identity.method,
        param=identity.param,
        title=alert.name,
        severity=alert.risk,
        confidence=alert.confidence,
        cwe_id=alert.cwe_id,
        wasc_id=alert.wasc_id,
        first_seen_at=seen_at,
        last_seen_at=seen_at,
    )


def _observe(finding: Finding, seen_at: datetime, alert: ScanAlert) -> None:
    """In any order: an old report may come after a recent scan."""
    finding.first_seen_at = min(finding.first_seen_at, seen_at)
    finding.last_seen_at = max(finding.last_seen_at, seen_at)
    told = (alert.name, alert.risk, alert.confidence, alert.cwe_id, alert.wasc_id)
    kept = (finding.title, finding.severity, finding.confidence, finding.cwe_id, finding.wasc_id)
    if _weight(*told) > _weight(*kept):
        finding.title, finding.severity, finding.confidence = told[:3]
        finding.cwe_id, finding.wasc_id = told[3:]
    finding.updated_at = utc_now()


def _weight(
    title: str,
    severity: ZapRisk,
    confidence: ScanAlertConfidence,
    cwe_id: int | None,
    wasc_id: int | None,
) -> tuple[int, int, str, int, int]:
    """The most serious alert speaks for the finding, whichever came first."""
    return (
        _SEVERITIES.index(severity),
        _CONFIDENCES.index(confidence),
        title,
        cwe_id or 0,
        wasc_id or 0,
    )
