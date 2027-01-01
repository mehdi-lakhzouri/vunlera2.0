"""The one ZAP, shared by the scans and the authentication tests: who uses it, and how it
is left.
"""

import asyncio
from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from time import monotonic
from typing import Any, cast

from redis.asyncio.lock import Lock
from redis.exceptions import LockError, RedisError
from sqlalchemy import CursorResult, null, update

from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap import passive
from app.integrations.zap.active import ActiveScanner
from app.integrations.zap.additions import remove_additions
from app.integrations.zap.borrowing import Borrowed, Unsaved, give_back
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.session import ZapSession, scan_name
from app.integrations.zap.spiders import AjaxSpider
from app.integrations.zap.tables import ZapSettings

logger = get_logger(__name__)

# Saves the results that a scan left in ZAP. False: they are still only there.
type Save = Callable[[Unsaved], Awaitable[bool]]

_LOCK = "zap-session"
# A busy ZAP takes long to obey. When it does not confirm in time, its results wait in it.
STOP_SECONDS = 100
_POLL_SECONDS = 1
# How long the browsers of a stopped spider may still send requests, one after another.
_QUIET_SECONDS = 5
# Shorter than the lease of a scan.
TIDY_SECONDS = 120


class ZapBusyError(Exception):
    """Somebody else has it."""


class ZapLostError(Exception):
    """It may be used by somebody else from now on."""


class Lease:
    def __init__(self, lock: Lock, seconds: float) -> None:
        self._lock = lock
        self._seconds = seconds
        self._ends_at = monotonic() + seconds

    async def renew(self) -> None:
        asked_at = monotonic()
        try:
            await self._lock.reacquire()
        except LockError as error:
            self._ends_at = 0
            raise ZapLostError from error
        except RedisError as error:
            raise ZapLostError from error
        self._ends_at = asked_at + self._seconds

    def lasts(self, seconds: float) -> bool:
        """Whether ZAP stays ours that long, even if Redis no longer answers."""
        return monotonic() + seconds < self._ends_at


@asynccontextmanager
async def zap_alone(
    resources: Resources, *, lease_seconds: float, patience_seconds: float
) -> AsyncGenerator[Lease]:
    """One use at a time. The lease ends by itself, in case the worker disappears."""
    lock = resources.redis.lock(
        f"{resources.settings.redis_key_prefix}{_LOCK}", timeout=lease_seconds
    )
    if not await lock.acquire(blocking_timeout=patience_seconds):
        raise ZapBusyError
    try:
        yield Lease(lock, lease_seconds)
    finally:
        with suppress(LockError, RedisError):
            await lock.release()


async def is_in_use(resources: Resources) -> bool:
    return bool(await resources.redis.exists(f"{resources.settings.redis_key_prefix}{_LOCK}"))


async def remember(resources: Resources, row: ZapSettings, borrowed: Borrowed | None) -> None:
    """Before ZAP changes, and once it is clean again."""
    value = null() if borrowed is None else borrowed.model_dump(mode="json")
    async with resources.database.sessions.begin() as session:
        changed = await session.execute(
            update(ZapSettings)
            .where(ZapSettings.id == 1, ZapSettings.base_url == row.base_url)
            .values(borrowed=value)
        )
    if borrowed is not None and cast("CursorResult[Any]", changed).rowcount != 1:
        raise ZapLostError


async def stop_everything(zap: ZapSession, borrowed: Borrowed) -> bool:
    """Whether ZAP confirms that nothing sends requests any more."""
    try:
        async with asyncio.timeout(STOP_SECONDS):
            while True:
                try:
                    await _stop(zap, borrowed)
                    return True
                except ZapError as error:
                    if not error.may_pass:
                        return False
                    logger.warning(
                        "ZAP did not stop: asking again", event_type="zap.retry", why=error.message
                    )
                # Stopping twice does no harm.
                await asyncio.sleep(_POLL_SECONDS)
    except TimeoutError:
        return False


async def _stop(zap: ZapSession, borrowed: Borrowed) -> None:
    if borrowed.attacks:
        # First: it is what does the most to the application.
        await zap.action("ascan", "stopAllScans")
    await zap.action("spider", "stopAllScans")
    if borrowed.client_scan is not None:
        await _stop_client_spider(zap, borrowed.client_scan)
    if borrowed.uses(AjaxSpider.component):
        ajax = AjaxSpider(zap)
        await ajax.stop()
        await _until(lambda: _ajax_spider_ended(ajax))
    await _until(lambda: _traditional_spiders_ended(zap))
    if borrowed.attacks:
        await _until(ActiveScanner(zap).all_ended)


async def _until(ended: Callable[[], Awaitable[bool]]) -> None:
    while True:
        if await ended():
            return
        await asyncio.sleep(_POLL_SECONDS)


async def _traditional_spiders_ended(zap: ZapSession) -> bool:
    scans = await zap.items("spider", "scans")
    return all(str(scan.get("state")) == "FINISHED" for scan in scans)


async def _ajax_spider_ended(spider: AjaxSpider) -> bool:
    return not await spider.is_running()


async def _client_spider_ended(zap: ZapSession, scan: str) -> bool:
    return await zap.number("clientSpider", "status", scanId=scan) >= 100


async def _stop_client_spider(zap: ZapSession, scan: str) -> None:
    try:
        await zap.action("clientSpider", "stop", scanId=scan)
        await _until(lambda: _client_spider_ended(zap, scan))
    except ZapCallError as error:
        # ZAP does not know this scan: it restarted since.
        if error.code != "illegal_parameter":
            raise


async def _forget(zap: ZapSession, *, browsers: bool) -> None:
    """The browsers close after the spider has stopped: their last requests would look
    like the work of somebody else to the next scan.
    """
    await zap.reset()
    while browsers:
        await asyncio.sleep(_QUIET_SECONDS)
        if await zap.count_exchanges() == 0:
            return
        await zap.reset()


async def tidy(resources: Resources, row: ZapSettings, zap: ZapSession, borrowed: Borrowed) -> bool:
    """Leaves nothing of a scan. False: ZAP is not usable until a later call succeeds.

    To call once the results are saved: ZAP forgets them here.
    """
    if borrowed.unsaved is not None:
        # A cleaning that fails half-way only has to be finished.
        borrowed = borrowed.model_copy(update={"unsaved": None})
        await remember(resources, row, borrowed)
    try:
        async with asyncio.timeout(TIDY_SECONDS):
            clean = await stop_everything(zap, borrowed)
            if clean:
                await passive.clear_queue(zap)
                await _forget(zap, browsers=borrowed.uses_browsers)
                await remove_additions(zap, borrowed)
                clean = await give_back(zap, borrowed)
    except (ZapError, TimeoutError):
        clean = False
    if clean:
        await remember(resources, row, None)
    else:
        logger.error("ZAP could not be cleaned", event_type="zap.not_clean")
    return clean


async def recover(
    resources: Resources, row: ZapSettings, zap: ZapSession, save: Save | None = None
) -> bool:
    """Finishes what a scan could not. To call before any use, with the lock.

    Without `save`, it refuses to erase results that are only in ZAP.
    """
    async with resources.database.sessions() as session:
        current = await session.get(ZapSettings, 1)
    if current is None or current.base_url != row.base_url or current.borrowed is None:
        return True
    borrowed = Borrowed.model_validate(current.borrowed)
    if (unsaved := borrowed.unsaved) is not None:
        if save is None:
            if await zap.holds(scan_name(unsaved.scan_id)):
                return False
        else:
            if not await stop_everything(zap, borrowed):
                return False
            unsaved = unsaved.model_copy(update={"tries": unsaved.tries + 1})
            await remember(resources, row, borrowed.model_copy(update={"unsaved": unsaved}))
            if not await save(unsaved):
                return False
    return await tidy(resources, row, zap, borrowed)
