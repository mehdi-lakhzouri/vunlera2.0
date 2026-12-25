"""Why a type of scan cannot run now. Read by the screens: `checks.py` decides again."""

from collections.abc import Iterable, Sequence

from app.core.config import Settings
from app.integrations.zap.capabilities import detect
from app.integrations.zap.enums import ZapCapabilityName, ZapPolicyStatus
from app.integrations.zap.policies.catalog import EvaluatedPolicy
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.readiness import capabilities
from app.modules.scans.checks import installed_add_ons
from app.modules.scans.configuration import STAGES
from app.modules.scans.enums import ScanBlocker, ScanType
from app.modules.scans.schemas import ScanBlockerOut


def blocker_of(
    scan_type: ScanType,
    zap: ZapSettings | None,
    policies: Sequence[EvaluatedPolicy],
    settings: Settings,
) -> ScanBlockerOut | None:
    """The first thing to fix. Nothing after it can be trusted before."""
    if code := _connection(zap, settings):
        return ScanBlockerOut(code=code)
    if missing := _missing_add_ons(scan_type, installed_add_ons(zap)):
        return ScanBlockerOut(code=ScanBlocker.ADD_ONS_MISSING, missing_add_ons=missing)
    if STAGES[scan_type].active_scan and (code := _policies(zap, policies)):
        return ScanBlockerOut(code=code)
    return None


def _connection(zap: ZapSettings | None, settings: Settings) -> ScanBlocker | None:
    if zap is None:
        return ScanBlocker.ZAP_NOT_CONFIGURED
    if not zap.enabled:
        return ScanBlocker.ZAP_DISABLED
    return ScanBlocker.ZAP_NOT_CONNECTED if capabilities(settings, zap).blockers else None


def _missing_add_ons(scan_type: ScanType, installed: Iterable[str]) -> list[str]:
    found = {capability.name: capability.missing_add_ons for capability in detect(installed)}
    stages = STAGES[scan_type]
    spider = found[ZapCapabilityName.TRADITIONAL_SPIDER]
    if stages.browser_spiders and not found[ZapCapabilityName.CLIENT_SPIDER]:
        # One spider is enough to explore.
        spider = []
    return [
        *spider,
        *(found[ZapCapabilityName.PASSIVE_SCAN] if stages.passive_scan else []),
        *(found[ZapCapabilityName.ACTIVE_SCAN] if stages.active_scan else []),
    ]


def _policies(zap: ZapSettings | None, policies: Sequence[EvaluatedPolicy]) -> ScanBlocker | None:
    """One policy that ZAP can run is enough."""
    statuses = {policy.compatibility.status for policy in policies}
    if ZapPolicyStatus.AVAILABLE in statuses:
        return None
    if zap is None or zap.policies_synced_at is None:
        # The policies are read after the rules that they name.
        if zap is None or zap.rules_synced_at is None:
            return ScanBlocker.RULES_NOT_SYNCHRONIZED
        return ScanBlocker.POLICIES_NOT_SYNCHRONIZED
    if ZapPolicyStatus.STALE in statuses:
        return ScanBlocker.POLICIES_STALE
    if ZapPolicyStatus.INCOMPATIBLE in statuses:
        return ScanBlocker.POLICIES_INCOMPATIBLE
    return ScanBlocker.NO_POLICY
