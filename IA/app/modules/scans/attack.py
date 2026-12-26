"""The active scan: the rules of a policy against what the spiders found.

ZAP does it all. This only sets its limits, starts it, and stops it.
"""

import asyncio
from contextlib import suppress
from typing import Any
from urllib.parse import urlsplit

from app.core.logging import get_logger
from app.integrations.zap.active import (
    BODY_FORMATS,
    INPUTS,
    PARAMETER_TYPES,
    ActiveScanner,
    AttackRule,
)
from app.integrations.zap.additions import add_policy, exclude_parameters, limit_rate
from app.integrations.zap.borrowing import CALLBACKS, NO_CALLBACKS
from app.integrations.zap.client import PolicyRule, ZapCallError, ZapError
from app.integrations.zap.policies.discovery import configuration as policy_configuration
from app.integrations.zap.tables import ZapScanPolicy
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.configuration import EffectiveRule, PolicyReference
from app.modules.scans.enums import ScanError, ScanRuleState, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.schemas import ScanAttack, ScanAttackRule
from app.modules.scans.stages import GRACE_SECONDS, count, follow

logger = get_logger(__name__)

_POLICY_READS = 4
_POLICY_SECONDS = 5

# Preparation


async def check_policy(run: Execution) -> None:
    """The one of ZAP must still be the one that the user saw. Once, a ZAP that had just
    started gave another content, then the right one again: it is asked a few times.
    """
    if (policy := run.configuration.active_policy) is None:
        return
    for attempt in range(_POLICY_READS):
        if attempt:
            run.asks_again("policy", "It is not the one of the scan.")
            await run.go_on()
            await asyncio.sleep(_POLICY_SECONDS)
        rules: list[dict[str, Any]] = []
        if policy.name in await run.client.policy_names():
            rules, found = policy_configuration(await run.client.policy_rules(policy.name))
            if found == policy.configuration_hash:
                return
        await _log_differences(run, policy, rules)
    raise StopScanError(ScanError.POLICY_CHANGED)


async def _log_differences(
    run: Execution, policy: PolicyReference, rules: list[dict[str, Any]]
) -> None:
    """Which rules, and which of their settings: the hash alone tells nothing."""
    async with run.resources.database.sessions() as session:
        stored = await session.get(ZapScanPolicy, policy.id)
    before = {rule["plugin_id"]: rule for rule in (stored.rules_config if stored else [])}
    now = {rule["plugin_id"]: rule for rule in rules}
    both = before.keys() & now.keys()
    fields = {name for i in both for name in now[i] if now[i][name] != before[i].get(name)}
    logger.warning(
        "The policy of ZAP is not the one of the scan",
        event_type="scan.policy_differs",
        scan_id=str(run.scan_id),
        missing=sorted(before.keys() - now.keys())[:20],
        added=sorted(now.keys() - before.keys())[:20],
        changed=sorted(i for i in both if now[i] != before[i])[:20],
        fields=sorted(fields),
    )


def options(run: Execution) -> dict[str, str]:
    if (settings := run.configuration.active_scan) is None:
        return {}
    values: dict[str, int | bool] = {
        "ascan.MaxScanDurationInMins": settings.max_duration_minutes,
        "ascan.MaxRuleDurationInMins": settings.max_rule_duration_minutes,
        "ascan.MaxAlertsPerRule": settings.max_alerts_per_rule,
        "ascan.ThreadPerHost": settings.thread_count,
        # The threads and the duration above are for each host.
        "ascan.HostPerScan": 1,
        "ascan.TargetParamsInjectable": sum(INPUTS[name] for name in settings.inputs),
        "ascan.TargetParamsEnabledRPC": sum(BODY_FORMATS[name] for name in settings.body_formats),
        "ascan.HandleAntiCSRFTokens": settings.handle_anti_csrf_tokens,
        "ascan.ScanHeadersAllRequests": settings.scan_all_headers,
        "ascan.ScanNullJsonValues": settings.scan_null_json_values,
        "ascan.AddQueryParam": settings.add_query_parameter,
        "ascan.EncodeCookieValues": settings.encode_cookie_values,
        "ascan.InjectPluginIdInHeader": settings.identify_requests,
    }
    found = {name: str(value).lower() for name, value in values.items()}
    if run.borrowed is not None and CALLBACKS in run.borrowed.options:
        # They would make the application call a server on the internet.
        found[CALLBACKS] = NO_CALLBACKS
    return found


async def prepare(run: Execution) -> None:
    if (settings := run.configuration.active_scan) is None:
        return
    excluded = [(p.name, PARAMETER_TYPES[p.location]) for p in settings.excluded_parameters]
    await exclude_parameters(run.zap, excluded)
    if settings.requests_per_second is not None:
        origins = run.configuration.scope.allowed_origins
        hosts = [urlsplit(origin).hostname or "" for origin in origins]
        await limit_rate(run.zap, run.own_name, hosts, settings.requests_per_second)
    if settings.changes_rules:
        await _write_policy(run, run.configuration.active_rules)


async def _write_policy(run: Execution, rules: list[EffectiveRule]) -> None:
    wanted = {r.plugin_id: (r.attack_strength.value, r.alert_threshold.value) for r in rules}
    await add_policy(run.zap, run.own_name, [(rule, *values) for rule, values in wanted.items()])
    # Read again: a rule that kept its own strength would attack more than asked.
    written = await run.client.policy_rules(run.own_name)
    if {rule.plugin_id: _values(rule) for rule in written if rule.enabled} != wanted:
        raise StopScanError(ScanError.POLICY_CHANGED)


def _values(rule: PolicyRule) -> tuple[str, str]:
    """The default of the policy, which is ours, is MEDIUM."""
    strength, threshold = rule.attack_strength.value, rule.alert_threshold.value
    return strength.replace("DEFAULT", "MEDIUM"), threshold.replace("DEFAULT", "MEDIUM")


# Execution


def _told(rule: AttackRule) -> ScanAttackRule:
    if rule.completed:
        state = ScanRuleState.COMPLETED
    elif rule.waiting:
        state = ScanRuleState.NOT_STARTED
    else:
        state = ScanRuleState.INTERRUPTED if rule.running else ScanRuleState.SKIPPED
    return ScanAttackRule(
        plugin_id=rule.plugin_id,
        name=rule.name,
        host=rule.host,
        state=state,
        reason=rule.status if rule.skipped else None,
        requests=rule.requests,
        alerts=rule.alerts,
        seconds=rule.seconds,
    )


async def attack(run: Execution, settings: ActiveScan) -> None:
    policy = run.configuration.active_policy
    if policy is None or run.visitor is None:
        raise StopScanError(ScanError.NOT_ALLOWED)
    await run.enter(ScanStep.ACTIVE_SCAN)
    scanner = ActiveScanner(run.zap)
    name = run.own_name if settings.changes_rules else policy.name
    try:
        scan = await scanner.start(run.visitor, name)
    except ZapCallError as error:
        if error.code != "missing_parameter":
            raise
        # The spiders left nothing in the site tree.
        run.warn(ScanWarning.NOTHING_ATTACKED)
        return

    async def read() -> None:
        state = await scanner.state(scan)
        run.attack_rules = [_told(rule) for rule in state.rules]
        run.counted(
            attack=ScanAttack(
                requests=state.requests,
                rules_total=len(state.rules),
                rules_done=sum(rule.completed for rule in state.rules),
                rules_skipped=sum(rule.skipped for rule in state.rules),
                current_rule=next((rule.name for rule in state.rules if rule.running), None),
            )
        )

    async def tell(run: Execution) -> None:
        await read()
        await count(run)

    limit = settings.max_duration_minutes * 60
    try:
        reached = await follow(run, scanner, scan, limit, limit + GRACE_SECONDS, tell)
    except StopScanError:
        # Its last figures are those of a few seconds ago.
        with suppress(ZapError):
            await read()
        raise
    if reached:
        run.warn(ScanWarning.ACTIVE_SCAN_TIME_LIMIT)
    elif (state := run.summary.attack) and state.rules_done < state.rules_total:
        run.warn(ScanWarning.ACTIVE_RULES_SKIPPED)
    if run.summary.attack is None or run.summary.attack.requests == 0:
        run.warn(ScanWarning.NOTHING_ATTACKED)
