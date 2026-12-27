"""Keeps the report of a scan that another ZAP ran. Nothing runs here."""

import asyncio
from typing import Annotated, Any
from uuid import UUID

from pydantic import Field, ValidationError, ValidatorFunctionWrapHandler, WrapValidator
from pydantic_core import PydanticCustomError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import save
from app.core.exceptions import invalid
from app.core.responses import ApiModel
from app.integrations.zap.enums import ZapRuleType
from app.integrations.zap.passive import RaisedAlert
from app.integrations.zap.reports import ZapReport
from app.integrations.zap.tables import ZapRule
from app.modules.findings import evidence
from app.modules.findings.linking import link_results
from app.modules.scans.collection import MAX_ALERTS, Found
from app.modules.scans.configuration import ScanScope
from app.modules.scans.enums import ScanPreset, ScanStatus, ScanType, ScanWarning
from app.modules.scans.lifecycle import utc_now
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.schemas import Name, ScanSummary
from app.modules.scans.service import Place
from app.modules.scans.tables import Scan


def _read(value: Any, read: ValidatorFunctionWrapHandler) -> ZapReport:
    """The place of a mistake inside a file helps nobody: only another file does."""
    try:
        return read(value)
    except ValidationError:
        raise PydanticCustomError("report", "must be the JSON report of ZAP") from None


class ImportIn(ApiModel):
    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    name: Name
    scope: ScanScope = Field(description="What is outside is not kept.")
    report: Annotated[ZapReport, WrapValidator(_read)] = Field(
        description="The JSON report of ZAP."
    )


async def import_report(session: AsyncSession, place: Place, body: ImportIn) -> Scan:
    perimeter, warnings = Perimeter(body.scope), list[ScanWarning]()
    raised = list(body.report.alerts())
    kept = [alert for alert in raised if perimeter.holds(alert.url)]
    if not kept:
        raise invalid("report", "holds no alert inside the scope of the target")
    if len(kept) < len(raised):
        warnings.append(ScanWarning.OUT_OF_SCOPE_IGNORED)
    if len(kept) > MAX_ALERTS:
        warnings.append(ScanWarning.RESULTS_TRUNCATED)

    found = Found()
    for alert in kept[:MAX_ALERTS]:
        found.keep(alert)
    now = utc_now()
    scan = Scan(
        id=body.id,
        project_id=place.project_id,
        target_id=place.target_id,
        name=body.name,
        type=await _type_of(session, kept),
        preset=ScanPreset.CUSTOM,
        status=ScanStatus.COMPLETED,
        summary=ScanSummary(
            alerts=found.count_alerts(), partial=False, warnings=warnings
        ).model_dump(mode="json"),
        imported_at=now,
        # When ZAP wrote it: its findings were seen then, not today.
        finished_at=min(body.report.created or now, now),
        created_by=place.actor_id,
        updated_by=place.actor_id,
    )
    session.add(scan)
    await save(session, "This scan already exists.")
    await found.store(session, scan.id)
    # Seconds of work for a large report: the other requests go on.
    exchanges = await asyncio.to_thread(evidence.from_report, found, perimeter)
    await evidence.store(session, exchanges)
    await link_results(session, scan.id)
    return scan


async def _type_of(session: AsyncSession, alerts: list[RaisedAlert]) -> ScanType:
    """A report does not tell its type: the rules that raised its alerts do."""
    rows = await session.execute(
        select(ZapRule.plugin_id, ZapRule.rule_type)
        .where(ZapRule.plugin_id.in_({alert.plugin_id for alert in alerts}))
        .distinct()
    )
    known = {row.plugin_id: row.rule_type for row in rows}
    # A rule that the catalog does not have: only an active one attacks.
    active = {
        known[alert.plugin_id] is ZapRuleType.ACTIVE
        if alert.plugin_id in known
        else bool(alert.attack)
        for alert in alerts
    }
    if active == {True, False}:
        return ScanType.FULL
    return ScanType.ACTIVE if True in active else ScanType.BASELINE
