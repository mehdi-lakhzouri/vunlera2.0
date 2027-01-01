"""The steps of a scan: explore, then analyse. Each one may stop the scan. The attack is in
attack.py.
"""

import asyncio
from collections.abc import Awaitable, Callable
from time import monotonic

from app.integrations.zap import passive
from app.integrations.zap.borrowing import Unsaved
from app.integrations.zap.client import ZapError
from app.integrations.zap.instance import stop_everything
from app.integrations.zap.session import Visitor
from app.integrations.zap.spiders import (
    UNKNOWN,
    AjaxSpider,
    ClientSpider,
    TraditionalSpider,
    Work,
)
from app.modules.scans import signed_in
from app.modules.scans.api_import import call_api
from app.modules.scans.configuration import AjaxSpider as AjaxSpiderSettings
from app.modules.scans.configuration import ClientSpider as ClientSpiderSettings
from app.modules.scans.configuration import PassiveScan
from app.modules.scans.enums import ScanError, ScanStatus, ScanStep, ScanWarning
from app.modules.scans.execution import PATIENCE_SECONDS, Execution, StopScanError
from app.modules.scans.schemas import ScanAlertCounts

POLL_SECONDS = 2.0
# Counting what ZAP holds costs it more than its progress.
_COUNT_EVERY = 5
# ZAP stops by itself at the limit. This is for the case where it does not.
GRACE_SECONDS = 60


# Following


async def patiently[T](run: Execution, read: Callable[[], Awaitable[T]]) -> T:
    """ZAP may be too busy to answer. Only for what reads: an action could run twice."""
    since: float | None = None
    while True:
        try:
            return await read()
        except ZapError as error:
            since = since or monotonic()
            if not error.may_pass or monotonic() - since > PATIENCE_SECONDS:
                raise
            run.asks_again("ZAP", error.message)
        await run.go_on()
        await asyncio.sleep(POLL_SECONDS)


async def count(run: Execution) -> None:
    """For the user who waits. The final counts come from what is stored."""
    run.counted(messages=await run.zap.count_exchanges())
    if run.configuration.passive_scan is not None:
        run.counted(pending_analysis=await passive.pending(run.zap))
    if run.configuration.raises_alerts:
        found = await passive.alerts_by_risk(run.zap)
        run.counted(alerts=ScanAlertCounts.model_validate(found))


async def follow(
    run: Execution,
    work: Work,
    scan: str,
    limit: int,
    deadline: int,
    tell: Callable[[Execution], Awaitable[None]] = count,
) -> bool:
    """Until ZAP stops. True: the time limit ended it, not the lack of work."""
    started, turn = monotonic(), 0
    while (progress := await patiently(run, lambda: work.progress(scan))) is not None:
        if monotonic() - started > deadline:
            if run.borrowed is None or not await stop_everything(run.zap, run.borrowed):
                raise StopScanError(ScanError.STOP_NOT_CONFIRMED)
            break
        if turn % _COUNT_EVERY == 0:
            await patiently(run, lambda: tell(run))
        await run.go_on(None if progress == UNKNOWN else progress)
        await signed_in.check(run)
        turn += 1
        await asyncio.sleep(POLL_SECONDS)
    await patiently(run, lambda: tell(run))
    return monotonic() - started >= limit


# Exploration


async def explore(run: Execution) -> None:
    configuration = run.configuration
    if run.borrowed is not None:
        # Stored first: if this worker disappears, another one saves what ZAP found.
        mine = Unsaved(scan_id=run.scan_id, only_finds_session=run.only_finds_session)
        await run.borrow(run.borrowed.model_copy(update={"unsaved": mine}))
    client, ajax = configuration.client_spider, configuration.ajax_spider
    if client is not None and client.enabled:
        # First: it only follows what is new to ZAP, and what it finds helps the other one.
        await run.enter(ScanStep.CLIENT_SPIDER)
        await _crawl_with_browser(run, client)
    if ajax is not None and ajax.enabled:
        await run.enter(ScanStep.AJAX_SPIDER)
        await _crawl_by_clicking(run, ajax)
    if configuration.explores_with_browsers:
        await signed_in.sign_in_after_browsers(run)
    # Before the links: this spider also follows what the API answered.
    await call_api(run)
    if configuration.traditional_spider.enabled:
        await run.enter(ScanStep.TRADITIONAL_SPIDER)
        await _crawl_links(run)


def _visitor(run: Execution) -> Visitor:
    if run.visitor is None:
        raise StopScanError(ScanError.INTERNAL_ERROR)
    return run.visitor


async def _crawl_links(run: Execution) -> None:
    settings = run.configuration.traditional_spider
    spider = TraditionalSpider(run.zap, max_children=settings.max_children)
    scan = await spider.start(run.configuration.scope.base_url, _visitor(run))
    run.traditional_scan = scan
    limit = settings.max_duration_minutes * 60
    if await follow(run, spider, scan, limit, limit + GRACE_SECONDS):
        run.warn(ScanWarning.TRADITIONAL_SPIDER_TIME_LIMIT)


async def _crawl_with_browser(run: Execution, settings: ClientSpiderSettings) -> None:
    spider = ClientSpider(
        run.zap,
        browser=settings.browser,
        max_depth=settings.max_depth,
        browsers=settings.browser_count,
    )
    before = await run.zap.count_exchanges()
    scan = await spider.start(run.configuration.scope.base_url, _visitor(run))
    if run.borrowed is not None:
        await run.borrow(run.borrowed.model_copy(update={"client_scan": scan}))
    limit = settings.max_duration_minutes * 60
    # Its limit does not count the pages that the browsers have already opened.
    if await follow(run, spider, scan, limit, 2 * limit + GRACE_SECONDS):
        run.warn(ScanWarning.CLIENT_SPIDER_TIME_LIMIT)
    if await patiently(run, run.zap.count_exchanges) == before:
        # ZAP does not say that its browser did not start.
        raise StopScanError(ScanError.BROWSER_UNAVAILABLE)
    found = await patiently(run, lambda: run.zap.items("core", "urls", baseurl=""))
    run.browsed = [str(url) for url in found]


async def _crawl_by_clicking(run: Execution, settings: AjaxSpiderSettings) -> None:
    spider = AjaxSpider(run.zap)
    run.ajax_started = True
    await spider.start(run.configuration.scope.base_url, _visitor(run))
    limit = settings.max_duration_minutes * 60
    if await follow(run, spider, "", limit, limit + GRACE_SECONDS):
        run.warn(ScanWarning.AJAX_SPIDER_TIME_LIMIT)
    if await patiently(run, spider.count) == 0:
        # As with the other one, ZAP does not say that its browser did not start.
        raise StopScanError(ScanError.BROWSER_UNAVAILABLE)


# Analysis


async def analyse(run: Execution, settings: PassiveScan) -> None:
    """ZAP analysed during the exploration. This waits for the rest."""
    await run.enter(ScanStep.PASSIVE_SCAN)
    started, empty = monotonic(), 0
    while True:
        await patiently(run, lambda: count(run))
        # Twice: a message leaves the queue before its analysis ends.
        empty = empty + 1 if run.summary.pending_analysis == 0 else 0
        if empty == 2:
            return
        if monotonic() - started > settings.max_wait_minutes * 60:
            raise StopScanError(ScanError.ANALYSIS_UNFINISHED, ScanStatus.TIMEOUT)
        # ZAP tells what remains, not a percentage.
        await run.go_on()
        await asyncio.sleep(POLL_SECONDS)
