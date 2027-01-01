"""The first step of a scan: ZAP is checked, borrowed, set, and closed to anything outside
the scope.
"""

from app.integrations.zap import callbacks, passive
from app.integrations.zap.active import ActiveScanner
from app.integrations.zap.borrowing import OFF, RuleState, read, set_mode, set_options, set_rules
from app.integrations.zap.capabilities import EXPERIMENTAL_MATURITIES
from app.integrations.zap.client import ZapCallError
from app.integrations.zap.enums import ZapRuleType
from app.integrations.zap.instance import recover
from app.integrations.zap.session import Visitor, quoted
from app.integrations.zap.spiders import AjaxSpider, TraditionalSpider
from app.modules.scans import api_import, attack, signed_in
from app.modules.scans.enums import ScanError, ScanStep
from app.modules.scans.execution import Execution, StopScanError
from app.modules.scans.saving import Rescue


async def prepare(run: Execution) -> None:
    zap = run.zap
    await run.enter(ScanStep.PREPARING)
    before = Rescue(run.resources, run.row, run.client, zap, run.lease, waiting=run)
    if not await recover(run.resources, run.row, zap, before):
        raise StopScanError(ScanError.ZAP_NOT_CLEAN)
    await run.go_on()
    if await zap.holds_foreign_work() or not await ActiveScanner(zap).all_ended():
        raise StopScanError(ScanError.ZAP_IN_USE)
    if await AjaxSpider(zap).is_running():
        # ZAP has only one, and a new session would stop it.
        raise StopScanError(ScanError.ZAP_IN_USE)
    if await TraditionalSpider(zap, max_children=1).ignores_scope():
        raise StopScanError(ScanError.NOT_ALLOWED)
    await attack.check_policy(run)

    await _borrow(run)
    await _check_target(run)
    await api_import.read(run)
    # The checks are not a part of the scan.
    await zap.reset()
    await set_options(zap, _options(run) | attack.options(run))
    if run.borrowed is not None:
        await AjaxSpider(zap).allow(run.borrowed.always_allowed, enabled=False)
    await _set_passive_rules(run)
    await attack.prepare(run)
    context_id = await _open_context(run)
    await signed_in.sign_in(run, context_id)
    if run.session is not None and run.configuration.explores_with_browsers:
        await signed_in.sign_out(run)
        await zap.reset()
        await signed_in.leave_to_browsers(run, await _open_context(run))
    # Whatever happens next, ZAP refuses what is outside the context.
    await set_mode(zap, "protect")


async def _borrow(run: Execution) -> None:
    configuration, session = run.configuration, run.session
    client, ajax = configuration.client_spider, configuration.ajax_spider
    active = configuration.active_scan
    before = await read(
        run.zap,
        client_spider=client is not None and client.enabled,
        ajax_spider=ajax is not None and ajax.enabled,
        active_scan=active is not None,
        callbacks=active is not None and callbacks.ADD_ON in run.add_ons,
    )
    limited = active is not None and active.requests_per_second is not None
    await run.borrow(
        before.model_copy(
            update={
                "uses_browsers": configuration.explores_with_browsers
                or (session is not None and session.account.uses_browser),
                "policy": run.own_name if active else None,
                "rate_limit": run.own_name if limited else None,
                "script": session and session.account.script,
            }
        )
    )


async def _check_target(run: Execution) -> None:
    """Otherwise a spider would find nothing, and the scan would look complete."""
    await run.zap.reset()
    await set_mode(run.zap, "standard")
    try:
        await run.zap.action(
            "core", "accessUrl", url=run.configuration.scope.base_url, followRedirects="false"
        )
    except ZapCallError:
        raise StopScanError(ScanError.TARGET_UNREACHABLE) from None
    await signed_in.look_before(run)


def _options(run: Execution) -> dict[str, str]:
    spider, client = run.configuration.traditional_spider, run.configuration.client_spider
    ajax, analysis = run.configuration.ajax_spider, run.configuration.passive_scan
    safeguards = run.configuration.safeguards
    options: dict[str, int | bool | str] = {
        "spider.MaxDepth": spider.max_depth,
        "spider.MaxDuration": spider.max_duration_minutes,
        "spider.ThreadCount": spider.thread_count,
        "spider.MaxParseSizeBytes": spider.max_parse_size_bytes,
        "spider.ProcessForm": safeguards.submit_forms,
        "spider.PostForm": safeguards.submit_forms,
        "spider.LogoutAvoidance": safeguards.avoid_logout,
        "pscan.scanOnlyInScope": True,
    }
    if client is not None and client.enabled:
        options["clientSpider.MaxDuration"] = client.max_duration_minutes
        options["clientSpider.MaxChildren"] = client.max_children
    if ajax is not None and ajax.enabled:
        options |= {
            "ajaxSpider.MaxDuration": ajax.max_duration_minutes,
            "ajaxSpider.MaxCrawlDepth": ajax.max_depth,
            "ajaxSpider.MaxCrawlStates": ajax.max_states,
            "ajaxSpider.NumberOfBrowsers": ajax.browser_count,
            "ajaxSpider.BrowserId": ajax.browser,
            "ajaxSpider.ScopeCheck": safeguards.scope_check,
            "ajaxSpider.LogoutAvoidance": safeguards.avoid_logout,
        }
    if analysis is not None:
        options["pscan.maxAlertsPerRule"] = analysis.max_alerts_per_rule
        options["pscan.maxBodySizeInBytes"] = analysis.max_body_size_bytes
    return {name: str(value).lower() for name, value in options.items()}


async def _set_passive_rules(run: Execution) -> None:
    analysis = run.configuration.passive_scan
    # The type of the scan says what is analysed, but ZAP must still find the session.
    finds_session = run.session is not None and run.session.account.uses_browser
    await passive.switch(run.zap, enabled=analysis is not None or finds_session)
    if run.borrowed is None or not (analysis or finds_session):
        return
    general = analysis.alert_threshold if analysis else OFF
    thresholds: dict[int, str] = dict.fromkeys(run.borrowed.rules, general)
    exceptions: dict[int, str] = (
        {rule.plugin_id: rule.alert_threshold for rule in analysis.rules} if analysis else {}
    )
    if not exceptions.keys() <= thresholds.keys():
        # ZAP lost a rule since the validation.
        raise StopScanError(ScanError.NOT_ALLOWED)
    # The rules of ZAP that are not proven yet only run when a user chose them.
    for rule in await run.client.installed_rules(ZapRuleType.PASSIVE):
        if rule.status in EXPERIMENTAL_MATURITIES and rule.id in thresholds:
            thresholds[rule.id] = OFF
    thresholds |= exceptions
    if finds_session and thresholds.get(passive.SESSION_RULE) == OFF:
        thresholds[passive.SESSION_RULE] = "MEDIUM"
        run.only_finds_session = True
    wanted = {
        rule: RuleState(threshold=threshold, enabled=threshold != OFF)
        for rule, threshold in thresholds.items()
    }
    await set_rules(run.zap, wanted)


async def _open_context(run: Execution) -> str:
    zap, name = run.zap, run.own_name
    excluded = run.perimeter.excluded_patterns()
    if run.session and (logout := run.session.account.verification.logout_url):
        # This page only: `/` may be one.
        excluded.append(rf"{quoted(logout)}([?#&].*)?")
    context_id = await zap.open_context(name, run.perimeter.included_patterns(), excluded)
    await zap.action("context", "setContextInScope", contextName=name, booleanInScope="true")
    run.visitor = Visitor(name, context_id)
    return context_id
