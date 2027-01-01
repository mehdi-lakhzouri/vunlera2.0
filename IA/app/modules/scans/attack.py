"""The active scan: the rules of a policy against what the spiders found.

ZAP does it all. This only sets its limits, starts it, and stops it.
"""

import asyncio
from collections.abc import Awaitable, Callable
from contextlib import suppress
from time import monotonic
from typing import Any
from urllib.parse import urlsplit

from app.core.credentials import CredentialCipher
from app.core.logging import get_logger
from app.integrations.zap import callbacks
from app.integrations.zap.active import (
    BODY_FORMATS,
    INPUTS,
    PARAMETER_TYPES,
    ActiveScanner,
    AttackRule,
)
from app.integrations.zap.additions import add_policy, exclude_parameters, limit_rate
from app.integrations.zap.borrowing import CALLBACKS
from app.integrations.zap.client import PolicyRule, ZapCallError, ZapError
from app.integrations.zap.policies.discovery import configuration as policy_configuration
from app.integrations.zap.tables import ZapScanPolicy
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.configuration import EffectiveRule
from app.modules.scans.enums import ScanError, ScanRuleState, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.schemas import ScanAttack, ScanAttackRule, ScanCallbacks
from app.modules.scans.stages import GRACE_SECONDS, POLL_SECONDS, count, follow, patiently
from app.modules.scans.tuning import known

logger = get_logger(__name__)

_POLICY_READS = 4
_POLICY_SECONDS = 5

# Preparation


async def check_policy(run: Execution) -> None:
    """The rules that the scan takes from the policy of ZAP must still be as the user saw them.

    The others do not count: the scan attacks with its own copy, which leaves them out, and
    ZAP changes them by itself. Once restarted, it adds the rule of a script, 100043, to all its
    policies. The first reading says that it is enabled, and the next ones that it is not.
    """
    configuration = run.configuration
    policy, settings = configuration.active_policy, configuration.active_scan
    if policy is None or settings is None:
        return
    chosen = {rule.plugin_id for rule in settings.rules}
    taken = {rule.plugin_id for rule in configuration.active_rules} - chosen
    async with run.resources.database.sessions() as session:
        stored = await session.get(ZapScanPolicy, policy.id)
    if stored is None or stored.configuration_hash != policy.configuration_hash:
        raise StopScanError(ScanError.POLICY_CHANGED)
    before = _only(taken, stored.rules_config)
    for attempt in range(_POLICY_READS):
        if attempt:
            run.asks_again("policy", "It is not the one of the scan.")
            await run.go_on()
            await asyncio.sleep(_POLICY_SECONDS)
        rules: list[dict[str, Any]] = []
        if policy.name in await run.client.policy_names():
            rules, _ = policy_configuration(await run.client.policy_rules(policy.name))
        if (now := _only(taken, rules)) == before:
            return
        _log_differences(run, before, now)
    raise StopScanError(ScanError.POLICY_CHANGED)


type _Rules = dict[int, dict[str, Any]]


def _only(taken: set[int], rules: list[dict[str, Any]]) -> _Rules:
    return {rule["plugin_id"]: rule for rule in rules if rule["plugin_id"] in taken}


def _log_differences(run: Execution, before: _Rules, now: _Rules) -> None:
    both = before.keys() & now.keys()
    fields = {name for i in both for name in now[i] if now[i][name] != before[i].get(name)}
    logger.warning(
        "The policy of ZAP is not the one of the scan",
        event_type="scan.policy_differs",
        scan_id=str(run.scan_id),
        missing=sorted(before.keys() - now.keys())[:20],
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
        found[CALLBACKS] = callbacks.name_for_rules(callbacks.ready_service(run.row))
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
    cipher = CredentialCipher(run.resources.settings.credential_encryption_key)
    await callbacks.set_up(run.zap, run.row, cipher)
    await _write_policy(run, run.configuration.active_rules)


async def _write_policy(run: Execution, rules: list[EffectiveRule]) -> None:
    # A scan validated before the strengths were all explicit may still hold a DEFAULT.
    wanted = {r.plugin_id: (known(r.attack_strength), known(r.alert_threshold)) for r in rules}
    await add_policy(run.zap, run.own_name, [(rule, *values) for rule, values in wanted.items()])
    # Read again: a rule that kept its own strength would attack more than asked.
    written = await run.client.policy_rules(run.own_name)
    if {rule.plugin_id: _values(rule) for rule in written if rule.enabled} != wanted:
        raise StopScanError(ScanError.POLICY_NOT_WRITTEN)


def _values(rule: PolicyRule) -> tuple[str, str]:
    """The default of this policy, which is ours, is MEDIUM."""
    return known(rule.attack_strength), known(rule.alert_threshold)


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
    if run.visitor is None:
        raise StopScanError(ScanError.NOT_ALLOWED)
    await run.enter(ScanStep.ACTIVE_SCAN)
    scanner = ActiveScanner(run.zap)
    count_callbacks = await _callback_counter(run)
    try:
        scan = await scanner.start(run.visitor, run.own_name)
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
        await count_callbacks()
        await count(run)

    limit = settings.max_duration_minutes * 60
    try:
        reached = await follow(run, scanner, scan, limit, limit + GRACE_SECONDS, tell)
    except StopScanError:
        # Its last figures are those of a few seconds ago.
        with suppress(ZapError):
            await read()
        raise
    await _wait_for_callbacks(run, count_callbacks)
    if reached:
        run.warn(ScanWarning.ACTIVE_SCAN_TIME_LIMIT)
    elif (state := run.summary.attack) and state.rules_done < state.rules_total:
        run.warn(ScanWarning.ACTIVE_RULES_SKIPPED)
    if run.summary.attack is None or run.summary.attack.requests == 0:
        run.warn(ScanWarning.NOTHING_ATTACKED)


# The callbacks


async def _callback_counter(run: Execution) -> Callable[[], Awaitable[None]]:
    """What ZAP counts from now on. It counts since it started."""
    service = callbacks.ready_service(run.row)
    before = await callbacks.count(run.zap, service) if service else None

    async def read() -> None:
        if service is None:
            return
        now = await callbacks.count(run.zap, service) if before else None
        sent = now.sent - before.sent if now and before else None
        received = now.received - before.received if now and before else None
        run.counted(callbacks=ScanCallbacks(service=service, sent=sent, received=received))

    return read


async def _wait_for_callbacks(run: Execution, read: Callable[[], Awaitable[None]]) -> None:
    """A call may arrive after the attack that asked for it. ZAP then raises its alert."""
    found = run.summary.callbacks
    if found is None or found.sent == 0:
        return
    ends_at = monotonic() + callbacks.WAIT_SECONDS[found.service]
    while monotonic() < ends_at:
        await run.go_on()
        await asyncio.sleep(POLL_SECONDS)
    await patiently(run, read)
