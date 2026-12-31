"""Installs and updates the add-ons that Vunlera uses. ZAP does it, from its marketplace.

Only one at a time, and never during a scan. The rules and the policies are read again
right after: an add-on brings its own.
"""

import asyncio
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from typing import Self
from uuid import UUID, uuid4

from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credentials import CredentialCipher
from app.core.exceptions import AppError, conflict, invalid, not_found
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.zap.client import ZapCallError, ZapClient, ZapError
from app.integrations.zap.connection import check_and_store, open_zap
from app.integrations.zap.enums import ZapAddOnsChangeStatus as Status
from app.integrations.zap.instance import ZapBusyError, recover, zap_alone
from app.integrations.zap.policies.sync import sync_policies
from app.integrations.zap.rules.sync import sync_rules
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings

logger = get_logger(__name__)

LONGEST_SECONDS = 1_800
# A worker that disappeared says nothing.
LOST_AFTER_SECONDS = LONGEST_SECONDS + 120
_PATIENCE_SECONDS = 5
# ZAP answers once the add-on is downloaded and loaded.
_CALL_SECONDS = 300
# An add-on may restart the server of its API.
_RETURN_SECONDS = 120


class AddOnsChange(BaseModel):
    """The content of `add_ons_change`."""

    id: UUID
    # With the version that ZAP offered.
    add_ons: dict[str, str]
    status: Status = Status.RUNNING
    # Our own explanation, never what ZAP answered.
    message: str | None = None
    started_at: datetime
    ended_at: datetime | None = None

    @classmethod
    def of(cls, row: ZapSettings) -> Self | None:
        if row.add_ons_change is None:
            return None
        change = cls.model_validate(row.add_ons_change)
        ends_at = change.started_at + timedelta(seconds=LOST_AFTER_SECONDS)
        if change.status is Status.RUNNING and ends_at < datetime.now(UTC):
            return change.ended("It was interrupted. Read the add-ons again.", ends_at)
        return change

    def ended(self, problem: str | None, at: datetime) -> Self:
        status = Status.FAILED if problem else Status.SUCCEEDED
        return self.model_copy(update={"status": status, "message": problem, "ended_at": at})


async def request(session: AsyncSession, wanted: Iterable[str]) -> UUID:
    row = await session.get(ZapSettings, 1, with_for_update=True)
    if row is None:
        raise not_found("ZAP configuration")
    if not row.enabled:
        raise conflict("ZAP is disabled.")
    if (last := AddOnsChange.of(row)) and last.status is Status.RUNNING:
        raise conflict("ZAP is already installing add-ons.")
    # Only what the last check found, among the add-ons of `capabilities.MANAGED`.
    offered = {add_on["id"]: add_on["version"] for add_on in row.add_on_updates or []}
    chosen = sorted(set(wanted))
    if refused := [add_on for add_on in chosen if add_on not in offered]:
        raise invalid("addOns", f"ZAP offers nothing for {', '.join(refused)}")
    change = AddOnsChange(
        id=uuid4(),
        add_ons={add_on: offered[add_on] for add_on in chosen},
        started_at=datetime.now(UTC),
    )
    row.add_ons_change = change.model_dump(mode="json")
    return change.id


async def finish(resources: Resources, change_id: UUID, problem: str | None) -> None:
    async with resources.database.sessions.begin() as session:
        row = await session.get(ZapSettings, 1, with_for_update=True)
        change = AddOnsChange.of(row) if row else None
        # Another instance was configured meanwhile, or it was closed as lost.
        if row is None or change is None or change.id != change_id:
            return
        row.add_ons_change = change.ended(problem, datetime.now(UTC)).model_dump(mode="json")
    log = logger.warning if problem else logger.info
    log(
        "ZAP add-ons changed",
        event_type="zap.add_ons_changed",
        add_ons=sorted(change.add_ons),
        problem=problem,
    )


async def install(resources: Resources, change_id: UUID) -> None:
    """Delivered twice, it does nothing the second time."""
    async with resources.database.sessions() as session:
        row = await session.get(ZapSettings, 1)
    change = AddOnsChange.of(row) if row else None
    if row is None or change is None or change.id != change_id:
        return
    if change.status is not Status.RUNNING:
        return
    try:
        async with (
            asyncio.timeout(LONGEST_SECONDS),
            zap_alone(
                resources, lease_seconds=LOST_AFTER_SECONDS, patience_seconds=_PATIENCE_SECONDS
            ),
        ):
            problem = await _install(resources, row, change)
    except ZapBusyError:
        problem = "A scan or a test uses ZAP. Start again once it has ended."
    except TimeoutError:
        problem = "ZAP took too long. Read the add-ons again to see what it installed."
    except (ZapError, AppError) as error:
        problem = error.message
    except Exception as error:
        logger.error(
            "ZAP add-ons not installed",
            event_type="zap.add_ons_error",
            error_type=type(error).__name__,
        )
        problem = "The installation failed. Read the add-ons again to see what ZAP has."
    await finish(resources, change_id, problem)


async def _install(resources: Resources, row: ZapSettings, change: AddOnsChange) -> str | None:
    """What went wrong, if anything did."""
    cipher = CredentialCipher(resources.settings.credential_encryption_key)
    async with open_zap(row, cipher, resources.settings) as client:
        zap = ZapSession(client, _CALL_SECONDS)
        if not await recover(resources, row, zap):
            return "ZAP could not be cleaned after an earlier scan."
        if await zap.holds_foreign_work():
            return "Somebody else works in ZAP: it holds a context that is not ours."
        for add_on in change.add_ons:
            try:
                await zap.action("autoupdate", "installAddon", id=add_on)
            except ZapCallError:
                # The add-ons that ZAP has at the end tell the rest.
                logger.warning(
                    "ZAP refused an add-on", event_type="zap.add_on_refused", add_on=add_on
                )
            except ZapError as error:
                if not error.may_pass:
                    raise
                await _back(client)

    current = await check_and_store(resources.database, cipher, resources.settings)
    installed = {add_on["id"]: add_on["version"] for add_on in (current and current.add_ons) or []}
    missing = [name for name, version in change.add_ons.items() if installed.get(name) != version]
    # Even then: some of them may have changed the rules.
    rules = await sync_rules(resources, cipher)
    policies = await sync_policies(resources, cipher)
    if missing:
        return f"ZAP did not install {', '.join(missing)}."
    if rules.rules_sync_error or policies.policies_sync_error:
        return "Installed, but the catalogs could not be read again: synchronize them."
    return None


async def _back(client: ZapClient) -> None:
    async with asyncio.timeout(_RETURN_SECONDS):
        while True:
            try:
                return await client.ping()
            except ZapError:
                await asyncio.sleep(2)
