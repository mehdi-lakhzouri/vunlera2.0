"""What the synchronizations of the ZAP catalogs have in common.

Each reads everything first, without a transaction, then writes in a single one.
"""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager, suppress

from redis.exceptions import LockError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import conflict, not_found
from app.core.resources import Resources
from app.integrations.zap.connection import same_instance
from app.integrations.zap.tables import ZapSettings

# Below REQUEST_TIMEOUT_SECONDS, to record the failure and explain it.
MAX_SECONDS = 25
_LOCK_SECONDS = 60


@asynccontextmanager
async def one_at_a_time(resources: Resources, catalog: str) -> AsyncGenerator[None]:
    lock = resources.redis.lock(
        f"{resources.settings.redis_key_prefix}zap-{catalog}-sync", timeout=_LOCK_SECONDS
    )
    if not await lock.acquire(blocking=False):
        raise conflict("A synchronization is already running.")
    try:
        yield
    finally:
        with suppress(LockError):
            await lock.release()


async def usable_settings(resources: Resources) -> ZapSettings:
    async with resources.database.sessions() as session:
        row = await session.get(ZapSettings, 1)
    if row is None:
        raise not_found("ZAP configuration")
    if not row.enabled:
        raise conflict("ZAP is disabled.")
    return row


async def lock_settings(session: AsyncSession, used: ZapSettings) -> ZapSettings:
    """To write what was read with the settings `used`, if they are still the same."""
    current = await session.get(ZapSettings, 1, with_for_update=True)
    if current is None or not same_instance(current, used):
        raise conflict("The ZAP settings changed during the synchronization. Start it again.")
    return current
