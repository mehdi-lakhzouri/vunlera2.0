"""Reads what a scan found, before ZAP forgets it."""

from collections import Counter
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.zap import passive
from app.integrations.zap.borrowing import OFF
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.passive import RaisedAlert
from app.integrations.zap.session import unreadable
from app.integrations.zap.spiders import TraditionalSpider
from app.modules.scans.enums import (
    ScanAlertConfidence,
    ScanError,
    ScanResourceSource,
    ScanWarning,
)
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.masking import hide, mask_text, mask_url, secrets_in
from app.modules.scans.schemas import ScanAlertCounts
from app.modules.scans.tables import ScanAlert, ScanResource

MAX_RESOURCES = 5_000
MAX_ALERTS = 5_000

type _Row = dict[str, Any]


@dataclass(slots=True)
class Found:
    resources: list[_Row] = field(default_factory=list[_Row])
    alerts: list[_Row] = field(default_factory=list[_Row])
    # The same alerts, as ZAP gave them. Never stored: they are not masked.
    raised: list[RaisedAlert] = field(default_factory=list[RaisedAlert])

    def keep(self, alert: RaisedAlert, secrets: Collection[str] = ()) -> None:
        self.alerts.append(alert_row(alert, secrets))
        self.raised.append(alert)

    def count_alerts(self) -> ScanAlertCounts:
        counts = Counter(alert["risk"].value.lower() for alert in self.alerts)
        return ScanAlertCounts.model_validate(counts)

    async def store(self, session: AsyncSession, scan_id: UUID) -> None:
        for table, rows in ((ScanResource, self.resources), (ScanAlert, self.alerts)):
            if rows:
                await session.execute(insert(table), [row | {"scan_id": scan_id} for row in rows])


async def collect(run: Execution, found: Found) -> None:
    """Fills `found` as it goes: a failure keeps what was read before it."""
    await run.show()
    await _collect_resources(run, found)
    await run.show()
    run.counted(resources=len(found.resources), messages=await run.zap.count_exchanges())
    if run.configuration.passive_scan is not None:
        run.counted(pending_analysis=await passive.pending(run.zap))
    if run.configuration.raises_alerts:
        await _collect_alerts(run, found)
        run.counted(alerts=found.count_alerts())


def check_origins(run: Execution, sites: list[Any]) -> None:
    """The last guard. ZAP blocks before it sends, so this never happens."""
    if not all(run.perimeter.allows_origin(str(site)) for site in sites):
        raise StopScanError(ScanError.OUT_OF_SCOPE)


async def _collect_resources(run: Execution, found: Found) -> None:
    seen: set[str] = set()

    def keep(source: ScanResourceSource, url: str, method: str | None, status: int | None) -> None:
        if not run.perimeter.holds(url):
            if run.perimeter.excludes(url):
                run.warn(ScanWarning.EXCLUDED_PATH_REACHED)
            return
        masked = mask_url(url)
        if masked in seen:
            return
        if len(found.resources) >= MAX_RESOURCES:
            run.warn(ScanWarning.RESULTS_TRUNCATED)
            return
        seen.add(masked)
        found.resources.append(
            {"source": source, "url": masked, "method": method, "status_code": status}
        )

    browsed: list[str] = []
    if run.borrowed is not None and run.borrowed.client_scan is not None:
        # It has no results of its own: what the site tree had before the other spider.
        browsed = run.browsed or [
            str(url) for url in await run.zap.items("core", "urls", baseurl="")
        ]
    first = {mask_url(url) for url in browsed}
    if run.traditional_scan is not None:
        # Before the others: it is the only one that tells the method and the status.
        spider = TraditionalSpider(run.zap, max_children=1)
        for item in await spider.results(run.traditional_scan):
            url, status = str(item.get("url", "")), str(item.get("statusCode", ""))
            keep(
                ScanResourceSource.CLIENT_SPIDER
                if mask_url(url) in first
                else ScanResourceSource.TRADITIONAL_SPIDER,
                url,
                str(item.get("method", ""))[:20] or None,
                int(status) if status.isdigit() and status != "0" else None,
            )
    for url in browsed:
        keep(ScanResourceSource.CLIENT_SPIDER, url, None, None)
    check_origins(run, await run.zap.items("core", "sites"))


async def _collect_alerts(run: Execution, found: Found) -> None:
    secrets = run.session.account.secrets if run.session else ()
    analysis = run.configuration.passive_scan
    # Then the rule only ran to find the session: see preparation.py.
    unasked = analysis is None or any(
        rule.plugin_id == passive.SESSION_RULE and rule.alert_threshold == OFF
        for rule in analysis.rules
    )
    async for page in passive.alerts(run.zap):
        await run.show()
        for alert in page:
            if not run.perimeter.holds(alert.url):
                continue
            if unasked and alert.plugin_id == passive.SESSION_RULE:
                continue
            if len(found.alerts) >= MAX_ALERTS:
                run.warn(ScanWarning.RESULTS_TRUNCATED)
                return
            found.keep(alert, secrets)


def alert_row(alert: RaisedAlert, secrets: Collection[str] = ()) -> _Row:
    """What is stored. `secrets`: those of the account that was signed in."""
    try:
        risk = ZapRisk(alert.risk.upper())
        confidence = ScanAlertConfidence(alert.confidence.upper().replace(" ", "_"))
    except ValueError:
        raise unreadable() from None
    # A passive rule may only quote the value: a session ID, without the name of its parameter.
    # An attack is written in the address too, and must stay readable.
    quoted = [] if alert.attack else secrets_in(alert.url)
    return {
        "id": uuid4(),
        "plugin_id": alert.plugin_id,
        "alert_ref": alert.alert_ref,
        "name": alert.name[:300],
        "risk": risk,
        "confidence": confidence,
        "cwe_id": alert.cwe_id,
        "wasc_id": alert.wasc_id,
        "url": mask_url(hide(alert.url, secrets)),
        "method": alert.method[:20],
        "param": mask_text(hide(alert.param, secrets), 300),
        "attack": mask_text(hide(alert.attack, secrets), 600),
        "evidence": mask_text(hide(alert.evidence, [*secrets, *quoted]), 600),
        "details": mask_text(hide(alert.other, [*secrets, *quoted]), 2_000),
    }
