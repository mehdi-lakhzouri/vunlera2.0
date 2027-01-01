"""Changes the options of ZAP for a while, then puts them back.

They are global: they outlive the session, and whoever else uses this ZAP gets them. So
the original values are stored before the first change, and stay stored until ZAP is
seen to have them again. A worker that disappears leaves them to the next one.

ZAP does not tell whether its passive scanner is on: `on` is its default, and what it
gets back.
"""

from collections.abc import Mapping
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.integrations.zap.session import ZapSession, unreadable
from app.integrations.zap.spiders import AjaxSpider

# Component and name of an option, as its view calls it. A setter takes a parameter
# named after its type.
_SPIDER = {
    "MaxDepth": "Integer",
    "MaxDuration": "Integer",
    "ThreadCount": "Integer",
    "MaxParseSizeBytes": "Integer",
    "ProcessForm": "Boolean",
    "PostForm": "Boolean",
    "LogoutAvoidance": "Boolean",
}
_CLIENT_SPIDER = {"MaxDuration": "Integer", "MaxChildren": "Integer"}
_AJAX_SPIDER = {
    "MaxDuration": "Integer",
    "MaxCrawlDepth": "Integer",
    "MaxCrawlStates": "Integer",
    "NumberOfBrowsers": "Integer",
    "BrowserId": "String",
    "ScopeCheck": "String",
    "LogoutAvoidance": "Boolean",
}
_ACTIVE_SCAN = {
    "MaxScanDurationInMins": "Integer",
    "MaxRuleDurationInMins": "Integer",
    "MaxAlertsPerRule": "Integer",
    "ThreadPerHost": "Integer",
    "HostPerScan": "Integer",
    # Sums of flags: see active.py.
    "TargetParamsInjectable": "Integer",
    "TargetParamsEnabledRPC": "Integer",
    "HandleAntiCSRFTokens": "Boolean",
    "ScanHeadersAllRequests": "Boolean",
    "ScanNullJsonValues": "Boolean",
    "AddQueryParam": "Boolean",
    "EncodeCookieValues": "Boolean",
    "InjectPluginIdInHeader": "Boolean",
}
_OPTIONS = {
    "spider": _SPIDER,
    "clientSpider": _CLIENT_SPIDER,
    "ajaxSpider": _AJAX_SPIDER,
    "ascan": _ACTIVE_SCAN,
}
# The passive scanner names its views, its actions and their parameters otherwise.
_PASSIVE = {
    "scanOnlyInScope": ("setScanOnlyInScope", "onlyInScope"),
    "maxAlertsPerRule": ("setMaxAlertsPerRule", "maxAlerts"),
    "maxBodySizeInBytes": ("setMaxBodySizeInBytes", "maxSize"),
}
# The outside server that some active rules make the application call.
CALLBACKS = "oast.ActiveScanService"
NO_CALLBACKS = "None"
OFF = "OFF"


class RuleState(BaseModel):
    model_config = ConfigDict(frozen=True)

    threshold: str
    enabled: bool


# Its name as an expression, its type and its address.
type ExcludedParameter = tuple[str, str, str]


class Unsaved(BaseModel):
    """A scan whose results are only in ZAP. Whoever finds it saves them first."""

    scan_id: UUID
    # The rule that finds the session ran for that alone: see `Execution`.
    only_finds_session: bool = False
    # By others than the scan itself.
    tries: int = 0


class Borrowed(BaseModel):
    """The values that ZAP had, and what the scan adds. Stored in `zap_settings.borrowed`."""

    mode: str
    # Such as `spider.MaxDepth`.
    options: dict[str, str]
    rules: dict[int, RuleState]
    excluded_parameters: list[ExcludedParameter] = []
    # What the AJAX spider loads whatever the context. Off during a scan.
    always_allowed: list[str] = []

    # A client spider that may still run: unlike the other ones, ZAP cannot stop them all.
    client_scan: str | None = None
    # A browser may still send requests once everything has stopped.
    uses_browsers: bool = False
    # What the scan creates, by name: see additions.py.
    policy: str | None = None
    rate_limit: str | None = None
    script: str | None = None

    # Before its exploration, a scan has nothing to lose.
    unsaved: Unsaved | None = None

    @property
    def attacks(self) -> bool:
        return self.uses("ascan")

    def uses(self, component: str) -> bool:
        return any(option.startswith(f"{component}.") for option in self.options)


async def _rules(zap: ZapSession) -> dict[int, RuleState]:
    try:
        return {
            int(rule["id"]): RuleState(
                threshold=rule["alertThreshold"], enabled=str(rule["enabled"]).lower() == "true"
            )
            for rule in await zap.items("pscan", "scanners")
        }
    except (KeyError, TypeError, ValueError):
        raise unreadable() from None


async def excluded_parameters(zap: ZapSession) -> list[ExcludedParameter]:
    try:
        return [
            (item["parameter"], str(item["type"]["id"]), item["url"])
            for item in await zap.items("ascan", "excludedParams")
        ]
    except (KeyError, TypeError):
        raise unreadable() from None


async def read(
    zap: ZapSession,
    *,
    client_spider: bool,
    ajax_spider: bool = False,
    active_scan: bool = False,
    callbacks: bool = False,
) -> Borrowed:
    """What a scan will change. Without its add-on, a component has no options."""
    components = {
        "spider": True,
        "clientSpider": client_spider,
        "ajaxSpider": ajax_spider,
        "ascan": active_scan,
    }
    options = {
        f"{component}.{name}": await zap.text(component, f"option{name}")
        for component, wanted in components.items()
        if wanted
        for name in _OPTIONS[component]
    }
    options |= {f"pscan.{name}": await zap.text("pscan", name) for name in _PASSIVE}
    if callbacks:
        options[CALLBACKS] = await zap.text("oast", "getActiveScanService") or NO_CALLBACKS
    return Borrowed(
        mode=await zap.text("core", "mode"),
        options=options,
        rules=await _rules(zap),
        excluded_parameters=await excluded_parameters(zap) if active_scan else [],
        always_allowed=await AjaxSpider(zap).always_allowed() if ajax_spider else [],
    )


async def _set(zap: ZapSession, option: str, value: str) -> None:
    component, _, name = option.partition(".")
    if option == CALLBACKS:
        await zap.action(component, "setActiveScanService", name=value)
    elif component == "pscan":
        action, parameter = _PASSIVE[name]
        await zap.action(component, action, **{parameter: value})
    else:
        parameter = _OPTIONS[component][name]
        await zap.action(component, f"setOption{name}", **{parameter: value})


async def set_options(zap: ZapSession, wanted: Mapping[str, str]) -> None:
    for option, value in wanted.items():
        await _set(zap, option, value)


async def set_mode(zap: ZapSession, mode: str) -> None:
    await zap.action("core", "setMode", mode=mode)


async def set_rules(zap: ZapSession, wanted: Mapping[int, RuleState]) -> None:
    """Only those that differ: ZAP takes them one by one."""
    current = await _rules(zap)
    for rule, state in wanted.items():
        if rule not in current or current[rule] == state:
            continue
        # OFF also disables the rule, and anything else enables it.
        await zap.action(
            "pscan", "setScannerAlertThreshold", id=str(rule), alertThreshold=state.threshold
        )
        if state.enabled != (state.threshold != OFF):
            action = "enableScanners" if state.enabled else "disableScanners"
            await zap.action("pscan", action, ids=str(rule))


async def give_back(zap: ZapSession, borrowed: Borrowed) -> bool:
    """False: ZAP accepted everything, and still does not have its values again."""
    await set_options(zap, borrowed.options)
    await AjaxSpider(zap).allow(borrowed.always_allowed, enabled=True)
    await set_rules(zap, borrowed.rules)
    await zap.action("pscan", "setEnabled", enabled="true")
    await set_mode(zap, borrowed.mode)
    now = await read(
        zap,
        client_spider=borrowed.uses("clientSpider"),
        ajax_spider=borrowed.uses("ajaxSpider"),
        active_scan=borrowed.attacks,
        callbacks=borrowed.uses("oast"),
    )
    kept = {"mode", "options", "rules", "excluded_parameters", "always_allowed"}
    return now.model_dump(include=kept) == borrowed.model_dump(include=kept)
