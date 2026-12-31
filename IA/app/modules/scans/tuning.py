"""The active rules of a scan: those of its policy, and what the user changed."""

from collections.abc import Collection, Iterable

from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import ZapAlertThreshold, ZapAttackStrength
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.configuration import EffectiveRule


def effective_rules(
    policy: Iterable[PolicyRule], settings: ActiveScan, experimental: Collection[int] = ()
) -> list[EffectiveRule]:
    """Only those that run, in the order of their numbers.

    Every one with its own strength: ZAP answers DEFAULT for a rule that follows its
    policy, and never tells what that default is. It could be INSANE. Such a rule gets
    MEDIUM, the default of ZAP, and `attack.py` writes it in a policy of the scan.

    `experimental`: the Beta and Alpha rules. The policies of ZAP enable them as soon as they
    are installed; here, only a user does, one by one.
    """
    exceptions = {rule.plugin_id: rule for rule in settings.rules}
    found: list[EffectiveRule] = []
    for rule in sorted(policy, key=lambda rule: rule.plugin_id):
        strength = ZapAttackStrength(known(rule.attack_strength))
        threshold = ZapAlertThreshold(known(rule.alert_threshold))
        before = (rule.enabled, strength, threshold)
        if exception := exceptions.get(rule.plugin_id):
            strength = ZapAttackStrength(exception.attack_strength)
            threshold = ZapAlertThreshold(exception.alert_threshold)
        elif not rule.enabled or rule.plugin_id in experimental:
            continue
        else:
            strength = ZapAttackStrength(settings.attack_strength or strength)
            threshold = ZapAlertThreshold(settings.alert_threshold or threshold)
        if threshold is ZapAlertThreshold.OFF:
            continue
        found.append(
            EffectiveRule(
                plugin_id=rule.plugin_id,
                attack_strength=strength,
                alert_threshold=threshold,
                changed=(True, strength, threshold) != before,
            )
        )
    return found


def known(value: str) -> str:
    """What the rule gets."""
    return "MEDIUM" if value == "DEFAULT" else value


def left_out(
    policy: Iterable[PolicyRule], settings: ActiveScan, experimental: Collection[int]
) -> int:
    """How many Beta and Alpha rules of the policy do not run, because nobody chose them."""
    exceptions = {rule.plugin_id for rule in settings.rules}
    return sum(
        rule.enabled and rule.plugin_id in experimental and rule.plugin_id not in exceptions
        for rule in policy
    )


def hidden_defaults(
    policy: Iterable[PolicyRule], settings: ActiveScan, experimental: Collection[int] = ()
) -> int:
    """How many rules get MEDIUM because their own value is unknown."""
    exceptions = {rule.plugin_id for rule in settings.rules}
    return sum(
        rule.enabled
        and rule.plugin_id not in exceptions
        and rule.plugin_id not in experimental
        and (
            (rule.attack_strength == "DEFAULT" and settings.attack_strength is None)
            or (rule.alert_threshold == "DEFAULT" and settings.alert_threshold is None)
        )
        for rule in policy
    )
