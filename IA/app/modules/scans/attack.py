"""The active scan: the rules of a policy against what the spiders found.

ZAP does it all. This only sets its limits, starts it, and stops it.
"""

from contextlib import suppress
from urllib.parse import urlsplit

from app.integrations.zap.active import BODY_FORMATS, INPUTS, PARAMETER_TYPES, ActiveScanner
from app.integrations.zap.additions import add_policy, exclude_parameters, limit_rate
from app.integrations.zap.borrowing import CALLBACKS, NO_CALLBACKS
from app.integrations.zap.client import PolicyRule, ZapCallError, ZapError
from app.integrations.zap.policies.discovery import configuration as policy_configuration
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.configuration import EffectiveRule
from app.modules.scans.enums import ScanError, ScanStep, ScanWarning
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.schemas import ScanAttack
from app.modules.scans.stages import GRACE_SECONDS, count, follow

# Preparation


async def check_policy(run: Execution) -> None:
    """The one of ZAP must still be the one that the user saw."""
    if (policy := run.configuration.active_policy) is None:
        return
    if policy.name not in await run.client.policy_names():
        raise StopScanError(ScanError.POLICY_CHANGED)
    _, found = policy_configuration(await run.client.policy_rules(policy.name))
    if found != policy.configuration_hash:
        raise StopScanError(ScanError.POLICY_CHANGED)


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
        run.counted(
            attack=ScanAttack(
                requests=state.requests,
                rules_total=state.rules_total,
                rules_done=state.rules_done,
                rules_skipped=state.rules_skipped,
                current_rule=state.current_rule,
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
