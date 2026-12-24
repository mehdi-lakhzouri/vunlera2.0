"""What a test needs before it may run. Read by the screens, and again by the worker."""

import hashlib
import json

from app.core.config import Settings
from app.integrations.zap.address import origin_of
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


def blockers(settings: Settings, zap: ZapSettings | None) -> list[AuthBlocker]:
    ready = zap is not None and zap.enabled and zap.last_status in _USABLE
    secure = zap is None or (zap.base_url.startswith("https://") and settings.zap_ca_file)
    found = {
        AuthBlocker.ZAP_NOT_READY: not ready,
        AuthBlocker.ZAP_NOT_SECURE: not secure,
        AuthBlocker.NETWORK_NOT_RESTRICTED: not settings.zap_egress_restricted,
        AuthBlocker.NO_LABORATORY: not settings.auth_test_allowed_origins,
    }
    return [blocker for blocker, present in found.items() if present]


def _of_method(
    method: AuthMethod, settings: Settings, zap: ZapSettings | None, common: list[AuthBlocker]
) -> AuthMethodOut:
    installed = _versions(zap)
    missing = [name for name in _ADD_ONS.get(method, ()) if name not in installed]
    found: list[AuthBlocker] = []
    if missing:
        found.append(AuthBlocker.MISSING_ADD_ONS)
    if method is AuthMethod.AI_ASSISTED and not settings.zap_script_transfer_enabled:
        found.append(AuthBlocker.SCRIPT_TRANSFER_DISABLED)
    return AuthMethodOut(
        method=method, available=not (common or found), missing_add_ons=missing, blockers=found
    )


def capabilities(settings: Settings, zap: ZapSettings | None) -> AuthCapabilitiesOut:
    common = blockers(settings, zap)
    return AuthCapabilitiesOut(
        blockers=common,
        methods=[_of_method(method, settings, zap, common) for method in AuthMethod],
    )


def laboratory(settings: Settings, allowed_origins: list[str]) -> list[str]:
    """Where a test may go: in the scope of the target, and in the laboratory."""
    approved = {origin_of(origin) for origin in settings.auth_test_allowed_origins}
    wanted = {origin_of(origin) for origin in allowed_origins}
    return sorted(origin for origin in approved & wanted if origin)
