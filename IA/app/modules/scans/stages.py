"""The steps of a scan: prepare ZAP, explore, analyse. Each one may stop the scan."""

import asyncio
from time import monotonic

from app.integrations.zap import passive
from app.integrations.zap.borrowing import (
    OFF,
    RuleState,
    read,
    set_mode,
    set_options,
    set_rules,
)
from app.integrations.zap.egress import PUBLIC_ADDRESSES, Egress, reach
from app.integrations.zap.instance import recover, stop_everything
from app.integrations.zap.spiders import ClientSpider, Spider, TraditionalSpider
from app.modules.scans.configuration import ClientSpider as ClientSpiderSettings
from app.modules.scans.configuration import PassiveScan
from app.modules.scans.enums import ScanError, ScanStatus, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.schemas import ScanAlertCounts

POLL_SECONDS = 2.0
# Counting what ZAP holds costs it more than its progress.
_COUNT_EVERY = 5
# ZAP stops by itself at the limit. This is for the case where it does not.
_GRACE_SECONDS = 60


# Preparation


async def prepare(run: Execution) -> None:
    zap, configuration = run.zap, run.configuration
    await run.enter(ScanStep.PREPARING)
    if not await recover(run.resources, run.row, zap):
        raise StopScanError(ScanError.ZAP_NOT_CLEAN)
    await run.go_on()
    if await zap.holds_foreign_work():
        raise StopScanError(ScanError.ZAP_IN_USE)
    traditional = TraditionalSpider(zap, max_children=1)
    if await traditional.ignores_scope():
        raise StopScanError(ScanError.NOT_ALLOWED)

    client = configuration.client_spider
    await run.borrow(await read(zap, client_spider=client is not None and client.enabled))
    await _check_network(run)
    # The checks are not a part of the scan.
    await zap.reset()
    await set_options(zap, _options(run))
    await _set_passive_rules(run)
    await _set_context(run)
    # Whatever happens next, ZAP refuses what is outside the context.
    await set_mode(zap, "protect")


async def _check_network(run: Execution) -> None:
    zap = run.zap
    await zap.reset()
    await set_mode(zap, "standard")
    # First of all, an answer: otherwise the failures below would prove nothing.
    if await reach(run.client, run.configuration.scope.base_url) is not Egress.OPEN:
        raise StopScanError(ScanError.TARGET_UNREACHABLE)
    for address in PUBLIC_ADDRESSES:
        await run.go_on()
        match await reach(run.client, address):
            case Egress.OPEN:
                raise StopScanError(ScanError.NETWORK_NOT_RESTRICTED)
            case Egress.UNKNOWN:
                raise StopScanError(ScanError.NETWORK_NOT_VERIFIED)
            case Egress.BLOCKED:
                pass


def _options(run: Execution) -> dict[str, str]:
    spider, client = run.configuration.traditional_spider, run.configuration.client_spider
    analysis = run.configuration.passive_scan
    options: dict[str, int | bool] = {
        "spider.MaxDepth": spider.max_depth,
        "spider.MaxDuration": spider.max_duration_minutes,
        "spider.ThreadCount": spider.thread_count,
        "spider.MaxParseSizeBytes": spider.max_parse_size_bytes,
        "spider.ProcessForm": run.configuration.safeguards.submit_forms,
        "spider.PostForm": run.configuration.safeguards.submit_forms,
        "spider.LogoutAvoidance": run.configuration.safeguards.avoid_logout,
        "pscan.scanOnlyInScope": True,
    }
    if client is not None and client.enabled:
        options["clientSpider.MaxDuration"] = client.max_duration_minutes
        options["clientSpider.MaxChildren"] = client.max_children
    if analysis is not None:
        options["pscan.maxAlertsPerRule"] = analysis.max_alerts_per_rule
        options["pscan.maxBodySizeInBytes"] = analysis.max_body_size_bytes
    return {name: str(value).lower() for name, value in options.items()}


async def _set_passive_rules(run: Execution) -> None:
    analysis = run.configuration.passive_scan
    await passive.switch(run.zap, enabled=analysis is not None)
    if analysis is None or run.borrowed is None:
        return
    thresholds: dict[int, str] = dict.fromkeys(run.borrowed.rules, analysis.alert_threshold)
    exceptions: dict[int, str] = {r.plugin_id: r.alert_threshold for r in analysis.rules}
    if not exceptions.keys() <= thresholds.keys():
        # ZAP lost a rule since the validation.
        raise StopScanError(ScanError.NOT_ALLOWED)
    wanted = {
        rule: RuleState(threshold=threshold, enabled=threshold != OFF)
        for rule, threshold in (thresholds | exceptions).items()
    }
    await set_rules(run.zap, wanted)


async def _set_context(run: Execution) -> None:
    zap, context = run.zap, run.context
    await zap.action("context", "newContext", contextName=context)
    for pattern in run.perimeter.included_patterns():
        await zap.action("context", "includeInContext", contextName=context, regex=pattern)
    for pattern in run.perimeter.excluded_patterns():
        await zap.action("context", "excludeFromContext", contextName=context, regex=pattern)
    await zap.action("context", "setContextInScope", contextName=context, booleanInScope="true")


# Exploration


async def explore(run: Execution) -> None:
    configuration = run.configuration
    run.explored = True
    if configuration.traditional_spider.enabled:
        await run.enter(ScanStep.TRADITIONAL_SPIDER)
        await _crawl_links(run)
    client = configuration.client_spider
    if client is not None and client.enabled:
        await run.enter(ScanStep.CLIENT_SPIDER)
        await _crawl_with_browser(run, client)


async def _crawl_links(run: Execution) -> None:
    settings = run.configuration.traditional_spider
    spider = TraditionalSpider(run.zap, max_children=settings.max_children)
    scan = await spider.start(run.configuration.scope.base_url, run.context)
    run.traditional_scan = scan
    limit = settings.max_duration_minutes * 60
    if await _follow(run, spider, scan, limit, limit + _GRACE_SECONDS):
        run.warn(ScanWarning.TRADITIONAL_SPIDER_TIME_LIMIT)


async def _crawl_with_browser(run: Execution, settings: ClientSpiderSettings) -> None:
    spider = ClientSpider(
        run.zap,
        browser=settings.browser,
        max_depth=settings.max_depth,
        browsers=settings.browser_count,
    )
    before = await run.zap.count_exchanges()
    scan = await spider.start(run.configuration.scope.base_url, run.context)
    if run.borrowed is not None:
        await run.borrow(run.borrowed.model_copy(update={"client_scan": scan}))
    limit = settings.max_duration_minutes * 60
    # Its limit does not count the pages that the browsers have already opened.
    if await _follow(run, spider, scan, limit, 2 * limit + _GRACE_SECONDS):
        run.warn(ScanWarning.CLIENT_SPIDER_TIME_LIMIT)
    if await run.zap.count_exchanges() == before:
        # ZAP does not say that its browser did not start.
        raise StopScanError(ScanError.BROWSER_UNAVAILABLE)


async def _follow(run: Execution, spider: Spider, scan: str, limit: int, deadline: int) -> bool:
    """Until the spider stops. True: the time limit ended it, not the lack of pages."""
    started, turn = monotonic(), 0
    while (progress := await spider.progress(scan)) is not None:
        if monotonic() - started > deadline:
            client_scan = run.borrowed.client_scan if run.borrowed else None
            if not await stop_everything(run.zap, client_scan):
                raise StopScanError(ScanError.STOP_NOT_CONFIRMED)
            break
        if turn % _COUNT_EVERY == 0:
            await count(run)
        await run.go_on(progress)
        turn += 1
        await asyncio.sleep(POLL_SECONDS)
    await count(run)
    return monotonic() - started >= limit


async def count(run: Execution) -> None:
    """For the user who waits. The final counts come from what is stored."""
    run.counted(messages=await run.zap.count_exchanges())
    if run.configuration.passive_scan is not None:
        run.counted(
            pending_analysis=await passive.pending(run.zap),
            alerts=ScanAlertCounts.model_validate(await passive.alerts_by_risk(run.zap)),
        )


# Analysis


async def analyse(run: Execution, settings: PassiveScan) -> None:
    """ZAP analysed during the exploration. This waits for the rest."""
    await run.enter(ScanStep.PASSIVE_SCAN)
    started, empty = monotonic(), 0
    while True:
        await count(run)
        # Twice: a message leaves the queue before its analysis ends.
        empty = empty + 1 if run.summary.pending_analysis == 0 else 0
        if empty == 2:
            return
        if monotonic() - started > settings.max_wait_minutes * 60:
            raise StopScanError(ScanError.ANALYSIS_UNFINISHED, ScanStatus.TIMEOUT)
        # ZAP tells what remains, not a percentage.
        await run.go_on()
        await asyncio.sleep(POLL_SECONDS)
