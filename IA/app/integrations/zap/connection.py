"""The connection check: can ZAP be reached, does it accept the key, what can it do."""

import asyncio
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from time import perf_counter

from pydantic import SecretStr

from app.core.config import Settings
from app.core.credentials import CredentialCipher, CredentialError
from app.core.database import Database
from app.core.exceptions import AppError
from app.core.logging import get_logger
from app.integrations.zap.address import check_base_url
from app.integrations.zap.capabilities import MANAGED, missing_essentials
from app.integrations.zap.client import AddOn, ZapClient, ZapError
from app.integrations.zap.enums import ZapCheckStatus
from app.integrations.zap.tables import ZapSettings

logger = get_logger(__name__)

# backend-next waits 25 seconds for a check.
_MARKETPLACE_SECONDS = 4


@dataclass(slots=True)
class CheckResult:
    status: ZapCheckStatus
    message: str | None = None
    latency_ms: int | None = None
    api_key_required: bool | None = None
    version: str | None = None
    add_ons: list[AddOn] | None = None
    # None: ZAP could not tell.
    add_on_updates: list[AddOn] | None = None


async def check(base_url: str, api_key: SecretStr, timeout_seconds: float) -> CheckResult:
    """At most twice the timeout: once to connect, once to read the add-ons. Then a few
    seconds for what ZAP offers: a ZAP without the internet is not a failure.
    """
    async with ZapClient(base_url, api_key, timeout_seconds) as zap:
        try:
            async with asyncio.timeout(timeout_seconds):
                await zap.ping()
                started = perf_counter()
                version = await zap.version()
                latency = round((perf_counter() - started) * 1000)
                api_key_required = await zap.requires_key()
        except ZapError as error:
            return CheckResult(error.status, error.message)
        except TimeoutError:
            return CheckResult(ZapCheckStatus.TIMEOUT, "ZAP did not answer in time.")

        result = CheckResult(
            ZapCheckStatus.CONNECTED,
            latency_ms=latency,
            api_key_required=api_key_required,
            version=version,
        )
        try:
            async with asyncio.timeout(timeout_seconds):
                result.add_ons = await zap.installed_add_ons()
        except ZapError as error:
            result.status, result.message = ZapCheckStatus.DEGRADED, error.message
            return result
        except TimeoutError:
            result.status = ZapCheckStatus.DEGRADED
            result.message = "The list of add-ons did not arrive in time."
            return result
        installed = [add_on.id for add_on in result.add_ons]
        with suppress(ZapError, TimeoutError):
            async with asyncio.timeout(_MARKETPLACE_SECONDS):
                result.add_on_updates = await zap.offered_add_ons(MANAGED, installed)

    if missing := missing_essentials(installed):
        result.status = ZapCheckStatus.DEGRADED
        result.message = f"Essential add-ons are missing: {', '.join(missing)}."
    return result


def _apply(row: ZapSettings, result: CheckResult) -> None:
    now = datetime.now(UTC)
    row.last_status = result.status
    row.last_message = result.message
    row.last_checked_at = now
    row.latency_ms = result.latency_ms
    row.api_key_required = result.api_key_required
    if result.version is None:
        row.last_failure_at = now
        return
    row.last_success_at = now
    row.version = result.version
    if result.add_ons is not None:
        row.add_ons = [add_on.model_dump() for add_on in result.add_ons]
        row.inventory_at = now
        offered = result.add_on_updates
        row.add_on_updates = (
            None if offered is None else [add_on.model_dump() for add_on in offered]
        )


def api_key_of(row: ZapSettings, cipher: CredentialCipher, settings: Settings) -> SecretStr:
    """Validate the stored address again, including after a switch to production."""
    try:
        check_base_url(row.base_url, production=settings.is_production)
    except AppError:
        raise ZapError(ZapCheckStatus.UNREACHABLE, "Check the configured ZAP address.") from None
    try:
        return cipher.decrypt(row.credential_ciphertext)
    except CredentialError:
        raise ZapError(
            ZapCheckStatus.AUTHENTICATION_FAILED,
            "The stored API key cannot be decrypted: enter it again.",
        ) from None


def open_zap(row: ZapSettings, cipher: CredentialCipher, settings: Settings) -> ZapClient:
    key = api_key_of(row, cipher, settings)
    return ZapClient(row.base_url, key, row.timeout_seconds)


def same_instance(one: ZapSettings, other: ZapSettings) -> bool:
    return (one.base_url, one.credential_ciphertext) == (
        other.base_url,
        other.credential_ciphertext,
    )


async def check_and_store(
    database: Database, cipher: CredentialCipher, settings: Settings
) -> ZapSettings | None:
    """Not one transaction: none stays open while ZAP answers."""
    async with database.sessions() as session:
        row = await session.get(ZapSettings, 1)
    if row is None or not row.enabled:
        return row

    try:
        api_key = api_key_of(row, cipher, settings)
        result = await check(row.base_url, api_key, row.timeout_seconds)
    except ZapError as error:
        result = CheckResult(error.status, error.message)
    log = logger.info if result.status is ZapCheckStatus.CONNECTED else logger.warning
    log(
        "ZAP connection checked",
        event_type="zap.checked",
        status=result.status.value,
        latency_ms=result.latency_ms,
        version=result.version,
    )

    async with database.sessions.begin() as session:
        current = await session.get(ZapSettings, 1, with_for_update=True)
        # The address or the key may have changed during the check.
        if current and same_instance(current, row):
            _apply(current, result)
    return current
