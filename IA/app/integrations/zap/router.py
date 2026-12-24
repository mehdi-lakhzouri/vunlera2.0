"""Administration of the ZAP connection. backend-next only lets an ADMIN in."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credentials import CipherDep
from app.core.database import SessionDep
from app.core.exceptions import invalid, not_found
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.core.security import CallerDep
from app.integrations.zap.address import check_base_url
from app.integrations.zap.connection import check_and_store
from app.integrations.zap.schemas import (
    ZapAddOnsOut,
    ZapApiKeyIn,
    ZapCapabilitiesOut,
    ZapSettingsIn,
    ZapSettingsOut,
    ZapStatusOut,
    ZapVersionOut,
)
from app.integrations.zap.tables import ZapSettings

router = APIRouter(prefix="/zap", tags=["OWASP ZAP"])


async def _read(session: SessionDep) -> ZapSettings | None:
    return await session.get(ZapSettings, 1)


async def _check(resources: ResourcesDep, cipher: CipherDep) -> ZapSettings | None:
    return await check_and_store(resources.database, cipher, resources.settings)


CurrentDep = Annotated[ZapSettings | None, Depends(_read)]
CheckedDep = Annotated[ZapSettings | None, Depends(_check)]


async def _find(session: AsyncSession) -> ZapSettings:
    row = await session.get(ZapSettings, 1, with_for_update=True)
    if row is None:
        raise not_found("ZAP configuration")
    return row


def _changed(row: ZapSettings, actor_id: UUID | None) -> None:
    row.updated_by = actor_id
    row.updated_at = datetime.now(UTC)


@router.get("/settings", summary="The configured instance, without its API key.")
async def get_settings(row: CurrentDep) -> ApiResponse[ZapSettingsOut]:
    return success(ZapSettingsOut.of(row))


@router.put("/settings", summary="Configure the instance, or change its settings.")
async def put_settings(
    body: ZapSettingsIn,
    session: SessionDep,
    caller: CallerDep,
    resources: ResourcesDep,
    cipher: CipherDep,
) -> ApiResponse[ZapSettingsOut]:
    base_url = check_base_url(body.base_url, production=resources.settings.is_production)
    # There is no row to lock the first time.
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext('zap_settings'))"))
    row = await session.get(ZapSettings, 1, with_for_update=True)
    if body.api_key is None and (row is None or row.base_url != base_url):
        # Otherwise the stored key could be sent to another address.
        raise invalid("apiKey", "is required the first time and with a new address")
    if row is None:
        row = ZapSettings(id=1, enabled=body.enabled, created_by=caller.actor_id)
        session.add(row)
    elif row.base_url != base_url:
        row.forget_instance()
    row.base_url = base_url
    row.timeout_seconds = body.timeout_seconds
    row.switch(enabled=body.enabled)
    if body.api_key is not None:
        row.credential_ciphertext = cipher.encrypt(body.api_key)
        row.forget_check()
    _changed(row, caller.actor_id)
    await session.flush()
    return success(ZapSettingsOut.of(row))


@router.put("/settings/api-key", summary="Replace the API key.")
async def replace_api_key(
    body: ZapApiKeyIn, session: SessionDep, caller: CallerDep, cipher: CipherDep
) -> ApiResponse[ZapSettingsOut]:
    row = await _find(session)
    row.credential_ciphertext = cipher.encrypt(body.api_key)
    row.forget_check()
    _changed(row, caller.actor_id)
    return success(ZapSettingsOut.of(row))


async def _switch(session: AsyncSession, actor_id: UUID | None, *, enabled: bool) -> ZapSettings:
    row = await _find(session)
    row.switch(enabled=enabled)
    _changed(row, actor_id)
    return row


@router.post("/enable", summary="Use the instance again.")
async def enable(session: SessionDep, caller: CallerDep) -> ApiResponse[ZapSettingsOut]:
    return success(ZapSettingsOut.of(await _switch(session, caller.actor_id, enabled=True)))


@router.post("/disable", summary="Stop calling the instance. The settings stay.")
async def disable(session: SessionDep, caller: CallerDep) -> ApiResponse[ZapSettingsOut]:
    return success(ZapSettingsOut.of(await _switch(session, caller.actor_id, enabled=False)))


@router.get("/status", summary="Result of the last check. Calls nobody.")
async def get_status(row: CurrentDep) -> ApiResponse[ZapStatusOut]:
    return success(ZapStatusOut.of(row))


@router.post("/check", summary="Test the connection now, and refresh what is known of ZAP.")
async def check(row: CheckedDep) -> ApiResponse[ZapStatusOut]:
    return success(ZapStatusOut.of(row))


@router.get("/version", summary="Version found by the last successful check.")
async def get_version(row: CurrentDep) -> ApiResponse[ZapVersionOut]:
    return success(ZapVersionOut.of(row))


@router.get("/add-ons", summary="Installed add-ons, as last read.")
async def list_add_ons(row: CurrentDep) -> ApiResponse[ZapAddOnsOut]:
    return success(ZapAddOnsOut.of(row))


@router.post("/add-ons/refresh", summary="Read the add-ons again. Also a connection check.")
async def refresh_add_ons(row: CheckedDep) -> ApiResponse[ZapAddOnsOut]:
    return success(ZapAddOnsOut.of(row))


@router.get("/capabilities", summary="What the installed add-ons allow.")
async def list_capabilities(row: CurrentDep) -> ApiResponse[ZapCapabilitiesOut]:
    return success(ZapCapabilitiesOut.of(row))
