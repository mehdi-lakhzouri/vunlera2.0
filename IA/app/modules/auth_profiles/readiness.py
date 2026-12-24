"""What a test needs before it may run. Read by the screens, and again by the worker."""

import hashlib
import json

from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.integrations.zap.client import ZapError
from app.integrations.zap.connection import open_zap
from app.integrations.zap.enums import ZapCheckStatus
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.enums import AuthBlocker, AuthMethod
from app.modules.auth_profiles.schemas import AuthCapabilitiesOut, AuthMethodOut

# The other methods are part of ZAP itself.
_ADD_ONS: dict[AuthMethod, tuple[str, ...]] = {
    AuthMethod.BROWSER: ("authhelper", "selenium"),
    # For the sessions held by a header.
    AuthMethod.JSON: ("authhelper",),
    AuthMethod.AI_ASSISTED: ("authhelper", "selenium", "zest", "llm"),
}
_USABLE = {ZapCheckStatus.CONNECTED, ZapCheckStatus.DEGRADED}


def _versions(zap: ZapSettings | None) -> dict[str, str]:
    return {add_on["id"]: add_on["version"] for add_on in (zap and zap.add_ons) or []}


def fingerprint(zap: ZapSettings | None) -> str | None:
    """Changes with everything that could change a verdict."""
    if zap is None:
        return None
    add_ons = {name: version for name, version in _versions(zap).items() if name in _RELEVANT}
    return hashlib.sha256(
        json.dumps([zap.base_url, zap.version, add_ons], sort_keys=True).encode()
    ).hexdigest()


_RELEVANT = {name for names in _ADD_ONS.values() for name in names}


def capabilities(settings: Settings, zap: ZapSettings | None) -> AuthCapabilitiesOut:
    ready = zap is not None and zap.enabled and zap.last_status in _USABLE
    if zap and settings.is_production and not zap.base_url.startswith("https://"):
        ready = False
    common = [] if ready else [AuthBlocker.ZAP_NOT_READY]
    installed = _versions(zap)
    methods: list[AuthMethodOut] = []
    for method in AuthMethod:
        missing = [name for name in _ADD_ONS.get(method, ()) if name not in installed]
        methods.append(
            AuthMethodOut(
                method=method,
                available=ready and not missing,
                missing_add_ons=missing,
                blockers=[AuthBlocker.MISSING_ADD_ONS] if missing else [],
            )
        )
    return AuthCapabilitiesOut(blockers=common, methods=methods)


async def check_transfer(
    method: AuthMethodOut, zap: ZapSettings | None, cipher: CredentialCipher, settings: Settings
) -> AuthMethodOut:
    """Only the assisted method needs file transfer. Other methods use the cached inventory."""
    if method.method is not AuthMethod.AI_ASSISTED or not method.available or zap is None:
        return method
    try:
        async with open_zap(zap, cipher, settings) as client:
            if await client.supports_file_transfer():
                return method
    except ZapError:
        blocker = AuthBlocker.ZAP_NOT_READY
    else:
        blocker = AuthBlocker.SCRIPT_TRANSFER_DISABLED
    return method.model_copy(update={"available": False, "blockers": [blocker]})
