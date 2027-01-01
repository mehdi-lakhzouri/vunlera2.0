"""Reads what a scan found, before ZAP forgets it."""

from collections import Counter
from collections.abc import Collection
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.zap import passive
from app.integrations.zap.enums import ZapRisk
from app.integrations.zap.passive import RaisedAlert
from app.integrations.zap.session import unreadable
from app.integrations.zap.spiders import AjaxSpider, TraditionalSpider
from app.modules.scans.enums import (
    ScanAlertConfidence,
    ScanError,
    ScanResourceSource,
    ScanWarning,
)
from app.modules.scans.exchanges import mask_body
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
    # They are in PostgreSQL.
    stored: bool = False

    def clear(self) -> None:
        self.resources, self.alerts, self.raised = [], [], []

    def keep(self, alert: RaisedAlert, secrets: Collection[str] = ()) -> None:
        self.alerts.append(alert_row(alert, secrets))
        self.raised.append(alert)

    def count_alerts(self) -> ScanAlertCounts:
        counts = Counter(alert["risk"].value.lower() for alert in self.alerts)
        return ScanAlertCounts.model_validate(counts)

    async def store(self, session: AsyncSession, scan_id: UUID) -> None:
        """May come again after a failure: an alert of ZAP is there once, and keeps the
        identifier that it got first.
        """
        if self.resources:
            await session.execute(insert(ScanResource), _of(scan_id, self.resources))
        if not self.alerts:
            return
        new = insert(ScanAlert).on_conflict_do_nothing(
            index_elements=[ScanAlert.scan_id, ScanAlert.zap_alert_id]
        )
        await session.execute(new, _of(scan_id, self.alerts))
        stored = await session.execute(
            select(ScanAlert.zap_alert_id, ScanAlert.id).where(
                ScanAlert.scan_id == scan_id, ScanAlert.zap_alert_id.is_not(None)
            )
        )
        ids = {row.zap_alert_id: row.id for row in stored}
        for alert in self.alerts:
            alert["id"] = ids.get(alert["zap_alert_id"], alert["id"])


def _of(scan_id: UUID, rows: list[_Row]) -> list[_Row]:
    return [row | {"scan_id": scan_id} for row in rows]


async def collect(run: Execution, found: Found) -> None:
    """Fills `found` as it goes: a failure keeps what was read before it."""
    await run.show()
    await _collect_resources(run, found)
    await run.show()
    run.counted(resources=len(found.resources), messages=await run.zap.count_exchanges())
    await collect_alerts(run, found)


async def collect_alerts(run: Execution, found: Found) -> None:
    """Without the addresses: after the scan, nobody knows any more what found them."""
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
    # In their order: the first to find a page is its source.
    clicked = await AjaxSpider(run.zap).results() if run.ajax_started else []
    imported = run.imported or []
    first = dict.fromkeys(map(mask_url, imported), ScanResourceSource.API_IMPORT)
    first |= {mask_url(str(i.get("url", ""))): ScanResourceSource.AJAX_SPIDER for i in clicked}
    first |= dict.fromkeys(map(mask_url, browsed), ScanResourceSource.CLIENT_SPIDER)
    # These before the client spider: they tell the method and the status.
    crawled: list[_Row] = []
    if run.traditional_scan is not None:
        spider = TraditionalSpider(run.zap, max_children=1)
        crawled = await spider.results(run.traditional_scan)
    for item in [*crawled, *clicked]:
        url, status = str(item.get("url", "")), str(item.get("statusCode", ""))
        keep(
            first.get(mask_url(url), ScanResourceSource.TRADITIONAL_SPIDER),
            url,
            str(item.get("method", ""))[:20] or None,
            int(status) if status.isdigit() and status != "0" else None,
        )
    for url in [*browsed, *imported]:
        keep(first[mask_url(url)], url, None, None)
    check_origins(run, await run.zap.items("core", "sites"))


async def _collect_alerts(run: Execution, found: Found) -> None:
    async for page in passive.alerts(run.zap):
        await run.show()
        for alert in page:
            if not run.perimeter.holds(alert.url):
                continue
            if run.only_finds_session and alert.plugin_id == passive.SESSION_RULE:
                continue
            if len(found.alerts) >= MAX_ALERTS:
                run.warn(ScanWarning.RESULTS_TRUNCATED)
                return
            found.keep(alert, run.secrets)


def known_secrets(alert: RaisedAlert, secrets: Collection[str]) -> list[str]:
    """For its evidence and for its pages: what is hidden in one must be hidden in the other."""
    # A passive rule may only quote the value: a session ID, without the name of its parameter.
    # An attack is written in the address too, and must stay readable.
    return [*secrets, *([] if alert.attack else secrets_in(alert.url))]


def alert_row(alert: RaisedAlert, secrets: Collection[str] = ()) -> _Row:
    """What is stored. `secrets`: those of the account that was signed in."""
    try:
        risk = ZapRisk(alert.risk.upper())
        confidence = ScanAlertConfidence(alert.confidence.upper().replace(" ", "_"))
    except ValueError:
        raise unreadable() from None
    known = known_secrets(alert, secrets)
    return {
        "id": uuid4(),
        "zap_alert_id": alert.zap_id,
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
        "evidence": mask_body(hide(alert.evidence, known), 600),
        "details": mask_text(hide(alert.other, known), 2_000),
    }
