"""What prevents a scan from being validated, and a validated one from running.

Calls nobody: what ZAP has comes from the stored catalogs.
"""

import hashlib
import json

from pydantic import ValidationError
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.integrations.zap.capabilities import detect
from app.integrations.zap.enums import (
    ZapAttackStrength,
    ZapCapabilityName,
    ZapPolicyStatus,
    ZapRuleType,
)
from app.integrations.zap.policies.catalog import EvaluatedPolicy
from app.integrations.zap.policies.compatibility import configured_rules
from app.integrations.zap.tables import ZapRule, ZapSettings
from app.modules.auth_profiles.readiness import capabilities
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.scans.configuration import STAGES, EffectiveConfiguration, PassiveScan
from app.modules.scans.enums import ScanType
from app.modules.scans.tables import Scan

# Field and message.
type Issues = list[tuple[str, str]]


def available_engines(zap: ZapSettings | None) -> set[ZapCapabilityName]:
    """What the add-ons of ZAP allow, says its last check."""
    installed = [add_on["id"] for add_on in (zap and zap.add_ons) or []]
    return {capability.name for capability in detect(installed) if capability.available}


_CLIENT_SPIDER_OFF = (
    "The client spider is turned off on this server: its browser may submit forms. "
    "Choose FAST, or CUSTOM without it."
)


def engine_issues(
    configuration: EffectiveConfiguration, zap: ZapSettings | None, settings: Settings
) -> Issues:
    if capabilities(settings, zap).blockers:
        return [("zap", "ZAP is not connected.")]
    client, ajax = configuration.client_spider, configuration.ajax_spider
    used = {
        ZapCapabilityName.TRADITIONAL_SPIDER: configuration.traditional_spider.enabled,
        ZapCapabilityName.CLIENT_SPIDER: client is not None and client.enabled,
        ZapCapabilityName.AJAX_SPIDER: ajax is not None and ajax.enabled,
        ZapCapabilityName.PASSIVE_SCAN: configuration.passive_scan is not None,
        ZapCapabilityName.ACTIVE_SCAN: STAGES[configuration.type].active_scan,
    }
    available = available_engines(zap)
    issues = [
        ("zap", f"ZAP lacks an add-on for {name}.")
        for name, needed in used.items()
        if needed and name not in available
    ]
    if used[ZapCapabilityName.CLIENT_SPIDER] and not settings.scan_client_spider_enabled:
        issues.append(("clientSpider", _CLIENT_SPIDER_OFF))
    if used[ZapCapabilityName.AJAX_SPIDER]:
        issues.append(("ajaxSpider", "The AJAX spider is not available yet."))
    return issues


async def rule_issues(session: AsyncSession, passive: PassiveScan | None) -> Issues:
    wanted = {rule.plugin_id for rule in passive.rules} if passive else set[int]()
    if not wanted:
        return []
    known = await session.scalars(
        select(ZapRule.plugin_id).where(
            and_(
                ZapRule.plugin_id.in_(wanted),
                ZapRule.rule_type == ZapRuleType.PASSIVE,
                ZapRule.unavailable_at.is_(None),
            )
        )
    )
    return [
        ("customization.passiveScan.rules", f"{plugin_id} is not a passive rule of ZAP.")
        for plugin_id in sorted(wanted - set(known))
    ]


_POLICY_ISSUES = {
    ZapPolicyStatus.UNAVAILABLE: "ZAP no longer has this policy.",
    ZapPolicyStatus.STALE: "ZAP changed since the policies were read: synchronize them.",
    ZapPolicyStatus.INCOMPATIBLE: "This policy enables rules that ZAP cannot run.",
}


def policy_issues(scan_type: ScanType, policy: EvaluatedPolicy | None) -> Issues:
    if not STAGES[scan_type].active_scan:
        return []
    issues = [("type", "Active scans cannot be validated yet: their safeguards do not exist.")]
    if policy is None:
        return [*issues, ("policyId", "An active scan needs a policy.")]
    if message := _POLICY_ISSUES.get(policy.compatibility.status):
        issues.append(("policyId", message))
    if any(
        rule.enabled and rule.attack_strength is ZapAttackStrength.INSANE
        for rule in configured_rules(policy.row)
    ):
        issues.append(("policyId", "The attack strength INSANE is not allowed."))
    return issues


def profile_issues(
    profile: AuthProfile | None, zap: ZapSettings | None, settings: Settings
) -> Issues:
    if profile is None:
        return []
    if not profile.enabled or profile.archived_at or profile.deleted_at:
        return [("authProfileId", "This profile is disabled, archived or deleted.")]
    if profile.credential_ciphertext is None:
        return [("authProfileId", "This profile has no credentials.")]
    methods = capabilities(settings, zap).methods
    if any(method.missing_add_ons for method in methods if method.method is profile.method):
        return [("authProfileId", "ZAP lacks an add-on for the method of this profile.")]
    return []


# Before an execution


def frozen_configuration(scan: Scan) -> EffectiveConfiguration | None:
    """None when it is no longer the one that was validated."""
    stored = scan.effective_configuration
    content = json.dumps(stored, sort_keys=True)
    if hashlib.sha256(content.encode()).hexdigest() != scan.configuration_hash:
        return None
    try:
        return EffectiveConfiguration.model_validate(stored)
    except ValidationError:
        return None


async def execution_issues(
    session: AsyncSession,
    configuration: EffectiveConfiguration,
    zap: ZapSettings | None,
    settings: Settings,
) -> Issues:
    """ZAP and this server may have changed since the validation."""
    issues = engine_issues(configuration, zap, settings)
    issues += await rule_issues(session, configuration.passive_scan)
    if STAGES[configuration.type].active_scan:
        issues.append(("type", "Active scans cannot run yet."))
    if configuration.authentication is not None:
        issues.append(("authentication", "Scans with a profile cannot run yet."))
    return issues
