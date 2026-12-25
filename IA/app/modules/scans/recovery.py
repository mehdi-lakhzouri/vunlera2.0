"""After a worker disappeared: ZAP may still attack, with the settings of a dead scan."""

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.client import ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.instance import TIDY_SECONDS, ZapBusyError, recover, zap_alone
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.scans.lifecycle import SILENT_SECONDS, close_lost

logger = get_logger(__name__)

_CALL_SECONDS = 30
# The lease of the dead worker ends first.
_PATIENCE_SECONDS = SILENT_SECONDS + 10
LONGEST_SECONDS = _PATIENCE_SECONDS + TIDY_SECONDS + 60


async def recover_zap(resources: Resources) -> None:
    """Closes the lost scans, then stops ZAP and puts it back in order. When it cannot,
    the next use of ZAP tries again before anything else.
    """
    if await _abandoned(resources) is None:
        return
    try:
        async with zap_alone(
            resources, lease_seconds=SILENT_SECONDS, patience_seconds=_PATIENCE_SECONDS
        ):
            # Read again: whoever had ZAP may have cleaned it.
            if (row := await _abandoned(resources)) is None:
                return
            cipher = CredentialCipher(resources.settings.credential_encryption_key)
            async with open_zap(row, cipher, resources.settings) as client:
                clean = await recover(resources, row, ZapSession(client, _CALL_SECONDS))
    except ZapBusyError:
        # A scan is running: it is alive, and `borrowed` is its own.
        return
    except ZapError:
        clean = False
    logger.info("ZAP recovered", event_type="zap.recovered", clean=clean)


async def _abandoned(resources: Resources) -> ZapSettings | None:
    async with resources.database.sessions.begin() as session:
        await close_lost(session)
        row = await session.get(ZapSettings, 1)
        return row if row is not None and row.borrowed is not None else None
