"""After a scan that could not clean ZAP, or whose worker disappeared: ZAP may still attack,
with the settings of a dead scan, and still have results that nobody saved.
"""

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.client import ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.instance import (
    STOP_SECONDS,
    TIDY_SECONDS,
    ZapBusyError,
    ZapLostError,
    recover,
    zap_alone,
)
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.scans import saving
from app.modules.scans.lifecycle import SILENT_SECONDS, close_lost

logger = get_logger(__name__)

_CALL_SECONDS = 30
# The lease of the dead worker ends first.
_PATIENCE_SECONDS = SILENT_SECONDS + 10
LONGEST_SECONDS = _PATIENCE_SECONDS + STOP_SECONDS + saving.LONGEST_SECONDS + TIDY_SECONDS + 60


async def recover_zap(resources: Resources) -> bool:
    """Closes the lost scans, then stops ZAP, saves its results and puts it back in order.
    False when it cannot: this can be called again, and the next scan does the same first.
    """
    if await _abandoned(resources) is None:
        return True
    try:
        async with zap_alone(
            resources, lease_seconds=SILENT_SECONDS, patience_seconds=_PATIENCE_SECONDS
        ) as lease:
            # Read again: whoever had ZAP may have cleaned it.
            if (row := await _abandoned(resources)) is None:
                return True
            cipher = CredentialCipher(resources.settings.credential_encryption_key)
            async with open_zap(row, cipher, resources.settings) as client:
                zap = ZapSession(client, _CALL_SECONDS)
                save = saving.Rescue(resources, row, client, zap, lease)
                clean = await recover(resources, row, zap, save)
    except ZapBusyError:
        # A scan is running: it is alive, and `borrowed` is its own.
        return True
    except (ZapError, ZapLostError):
        clean = False
    logger.info("ZAP recovered", event_type="zap.recovered", clean=clean)
    return clean


async def _abandoned(resources: Resources) -> ZapSettings | None:
    async with resources.database.sessions.begin() as session:
        await close_lost(session)
        row = await session.get(ZapSettings, 1)
        return row if row is not None and row.borrowed is not None else None
