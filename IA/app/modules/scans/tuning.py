"""The active rules of a scan: those of its policy, and what the user changed."""

from collections.abc import Iterable

from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import ZapAlertThreshold, ZapAttackStrength
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.configuration import EffectiveRule


def effective_rules(policy: Iterable[PolicyRule], settings: ActiveScan) -> list[EffectiveRule]:
    """Only those that run, in the order of their numbers.

    A changed policy is written again in ZAP under another name. ZAP does not tell the
    default of the original, so its rules get MEDIUM, the default of ZAP.
    """
    exceptions = {rule.plugin_id: rule for rule in settings.rules}
    found: list[EffectiveRule] = []
    for rule in sorted(policy, key=lambda rule: rule.plugin_id):
        strength, threshold = rule.attack_strength, rule.alert_threshold
        if exception := exceptions.get(rule.plugin_id):
            strength = ZapAttackStrength(exception.attack_strength)
            threshold = ZapAlertThreshold(exception.alert_threshold)
        elif not rule.enabled:
            continue
        elif settings.changes_rules:
            strength = ZapAttackStrength(settings.attack_strength or _known(strength))
            threshold = ZapAlertThreshold(settings.alert_threshold or _known(threshold))
        if threshold is ZapAlertThreshold.OFF:
            continue
        before = (rule.enabled, rule.attack_strength, rule.alert_threshold)
        found.append(
            EffectiveRule(
                plugin_id=rule.plugin_id,
                attack_strength=strength,
                alert_threshold=threshold,
                changed=(True, strength, threshold) != before,
            )
        )
    return found


def _known(value: str) -> str:
    return "MEDIUM" if value == "DEFAULT" else value


def hidden_defaults(policy: Iterable[PolicyRule], settings: ActiveScan) -> int:
    """How many rules get MEDIUM because their own value is unknown."""
    if not settings.changes_rules:
        return 0
    exceptions = {rule.plugin_id for rule in settings.rules}
    return sum(
        rule.enabled
        and rule.plugin_id not in exceptions
        and (
            (rule.attack_strength == "DEFAULT" and settings.attack_strength is None)
            or (rule.alert_threshold == "DEFAULT" and settings.alert_threshold is None)
        )
        for rule in policy
    )
