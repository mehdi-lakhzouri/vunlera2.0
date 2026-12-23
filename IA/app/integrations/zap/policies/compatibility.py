"""Can a stored policy be trusted, and would its rules run? Calls nobody.

ZAP lists the rules it has, whatever a policy names. A rule is therefore missing when
the catalog of rules does not have it, or no longer.
"""

from collections.abc import Mapping
from dataclasses import dataclass

from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import ZapMissingReason, ZapPolicyStatus, ZapStaleReason
from app.integrations.zap.policies.discovery import add_ons_hash
from app.integrations.zap.tables import ZapScanPolicy, ZapSettings


@dataclass(frozen=True, slots=True)
class MissingRule:
    plugin_id: int
    enabled: bool
    reason: ZapMissingReason


@dataclass(frozen=True, slots=True)
class Compatibility:
    status: ZapPolicyStatus
    # Every enabled rule can run.
    compatible: bool
    stale_reasons: list[ZapStaleReason]
    missing: list[MissingRule]
    # Enabled rules that need a rule ZAP does not have.
    unmet: list[PolicyRule]
    # Installed rules that the policy did not have at its last synchronization.
    unlisted: list[int]


def configured_rules(policy: ZapScanPolicy) -> list[PolicyRule]:
    return [PolicyRule.model_validate(rule) for rule in policy.rules_config]


def _instance_changes(settings: ZapSettings | None) -> list[ZapStaleReason]:
    """What a check or a synchronization of the rules saw since the last one of the policies."""
    if settings is None or settings.policies_synced_at is None:
        return [ZapStaleReason.INSTANCE_CHANGED]
    synced_at = settings.policies_synced_at
    seen = [
        version
        for version, seen_at in (
            (settings.version, settings.last_success_at),
            (settings.rules_zap_version, settings.rules_synced_at),
        )
        if seen_at and seen_at > synced_at
    ]
    reasons: list[ZapStaleReason] = []
    if any(version != settings.policies_zap_version for version in seen):
        reasons.append(ZapStaleReason.VERSION_CHANGED)
    if settings.add_ons is not None and settings.inventory_at and settings.inventory_at > synced_at:
        installed = {add_on["id"]: add_on["version"] for add_on in settings.add_ons}
        if add_ons_hash(installed) != settings.policies_add_ons_hash:
            reasons.append(ZapStaleReason.ADD_ONS_CHANGED)
    return reasons


def _rules_are_newer(settings: ZapSettings | None) -> bool:
    return bool(
        settings
        and settings.rules_synced_at
        and settings.policies_synced_at
        and settings.rules_synced_at > settings.policies_synced_at
    )


def _status(policy: ZapScanPolicy, *, stale: bool, compatible: bool) -> ZapPolicyStatus:
    if policy.unavailable_at:
        return ZapPolicyStatus.UNAVAILABLE
    if stale:
        # Whatever else is known is about a ZAP that is gone.
        return ZapPolicyStatus.STALE
    return ZapPolicyStatus.AVAILABLE if compatible else ZapPolicyStatus.INCOMPATIBLE


def evaluate(
    policy: ZapScanPolicy, installed: Mapping[int, bool], settings: ZapSettings | None
) -> Compatibility:
    """`installed`: every active rule of the catalog, and whether ZAP still has it."""
    rules = configured_rules(policy)
    listed = {rule.plugin_id for rule in rules}
    missing = [
        MissingRule(
            rule.plugin_id,
            rule.enabled,
            ZapMissingReason.UNAVAILABLE
            if rule.plugin_id in installed
            else ZapMissingReason.NOT_IN_CATALOG,
        )
        for rule in rules
        if not installed.get(rule.plugin_id)
    ]
    unmet = [rule for rule in rules if rule.enabled and not rule.dependencies_available]
    unlisted = sorted(
        plugin_id for plugin_id, present in installed.items() if present and plugin_id not in listed
    )
    stale = _instance_changes(settings)
    if unlisted and _rules_are_newer(settings):
        stale.append(ZapStaleReason.RULES_CHANGED)

    compatible = not unmet and not any(rule.enabled for rule in missing)
    return Compatibility(
        _status(policy, stale=bool(stale), compatible=compatible),
        compatible,
        stale,
        missing,
        unmet,
        unlisted,
    )
