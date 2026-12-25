"""Changes the options of ZAP for a while, then puts them back.

They are global: they outlive the session, and whoever else uses this ZAP gets them. So
the original values are stored before the first change, and stay stored until ZAP is
seen to have them again. A worker that disappears leaves them to the next one.

ZAP does not tell whether its passive scanner is on: `on` is its default, and what it
gets back.
"""

from collections.abc import Mapping
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.integrations.zap.session import ZapSession, unreadable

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
_OPTIONS = {"spider": _SPIDER, "clientSpider": _CLIENT_SPIDER}
# The passive scanner names its views, its actions and their parameters otherwise.
_PASSIVE = {
    "scanOnlyInScope": ("setScanOnlyInScope", "onlyInScope"),
    "maxAlertsPerRule": ("setMaxAlertsPerRule", "maxAlerts"),
    "maxBodySizeInBytes": ("setMaxBodySizeInBytes", "maxSize"),
}
OFF = "OFF"


class RuleState(BaseModel):
    model_config = ConfigDict(frozen=True)

    threshold: str
    enabled: bool


class Borrowed(BaseModel):
    """The values that ZAP had. Stored in `zap_settings.borrowed`."""

    mode: str
    # Such as `spider.MaxDepth`.
    options: dict[str, str]
    rules: dict[int, RuleState]
    # A client spider that may still run: unlike the other one, ZAP cannot stop them all.
    client_scan: str | None = None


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


async def read(zap: ZapSession, *, client_spider: bool) -> Borrowed:
    """What a scan will change. Without its add-on, the client spider has no options."""
    options = {
        f"{component}.{name}": await zap.text(component, f"option{name}")
        for component, names in _OPTIONS.items()
        if client_spider or component != "clientSpider"
        for name in names
    }
    options |= {f"pscan.{name}": await zap.text("pscan", name) for name in _PASSIVE}
    return Borrowed(mode=await zap.text("core", "mode"), options=options, rules=await _rules(zap))


async def _set(zap: ZapSession, option: str, value: str) -> None:
    component, _, name = option.partition(".")
    if component == "pscan":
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
    await set_rules(zap, borrowed.rules)
    await zap.action("pscan", "setEnabled", enabled="true")
    await set_mode(zap, borrowed.mode)
    client_spider = any(name.startswith("clientSpider.") for name in borrowed.options)
    now: dict[str, Any] = (await read(zap, client_spider=client_spider)).model_dump()
    return now == borrowed.model_dump() | {"client_scan": None}
