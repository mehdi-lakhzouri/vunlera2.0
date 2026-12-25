"""What a scan adds to the settings of ZAP: a policy, a rate limit, excluded parameters and
a script. All of it outlives the session, so it goes away with the scan.

The policies of the user are read, and never written: a changed one is a new one.
"""

from collections.abc import Iterable, Sequence
from contextlib import suppress

from app.integrations.zap.borrowing import Borrowed, ExcludedParameter, excluded_parameters
from app.integrations.zap.client import ZapCallError, ZapError
from app.integrations.zap.session import ZapSession, quoted

# Number, attack strength and alert threshold.
type RuleSetting = tuple[int, str, str]


async def add_policy(zap: ZapSession, name: str, rules: Sequence[RuleSetting]) -> None:
    """With these rules only. ZAP starts from its template, which has them all."""
    await zap.action(
        "ascan",
        "addScanPolicy",
        scanPolicyName=name,
        attackStrength="MEDIUM",
        alertThreshold="MEDIUM",
    )
    await zap.action("ascan", "disableAllScanners", scanPolicyName=name)
    identifiers = ",".join(str(rule) for rule, *_ in rules)
    await zap.action("ascan", "enableScanners", ids=identifiers, scanPolicyName=name)
    for rule, strength, threshold in rules:
        of_rule = {"id": str(rule), "scanPolicyName": name}
        await zap.action("ascan", "setScannerAttackStrength", attackStrength=strength, **of_rule)
        await zap.action("ascan", "setScannerAlertThreshold", alertThreshold=threshold, **of_rule)


async def limit_rate(
    zap: ZapSession, name: str, hosts: Iterable[str], requests_per_second: int
) -> None:
    """For every request of ZAP to these hosts, all together."""
    await zap.action(
        "network",
        "addRateLimitRule",
        description=name,
        enabled="true",
        matchRegex="true",
        matchString="|".join(quoted(host) for host in sorted(set(hosts))),
        requestsPerSecond=str(requests_per_second),
        groupBy="RULE",
    )


async def exclude_parameters(zap: ZapSession, parameters: Iterable[tuple[str, int]]) -> None:
    """By exact name and by type, after those that ZAP already has."""
    for name, kind in parameters:
        await zap.action("ascan", "addExcludedParam", name=quoted(name), type=str(kind), url="*")


async def _restore_excluded(zap: ZapSession, before: list[ExcludedParameter]) -> None:
    current = await excluded_parameters(zap)
    # ZAP numbers them again after each removal: from the last one.
    for index, parameter in reversed(list(enumerate(current))):
        if parameter not in before:
            await zap.action("ascan", "removeExcludedParam", idx=str(index))


async def _remove(zap: ZapSession, component: str, action: str, **what: str) -> None:
    try:
        await zap.action(component, action, **what)
    except ZapCallError as error:
        # Never created, or already gone.
        if error.code != "does_not_exist":
            raise


async def remove_script(zap: ZapSession, name: str) -> None:
    """ZAP has no call to delete the file. It is emptied, when the file transfer allows it."""
    await _remove(zap, "script", "remove", scriptName=name)
    with suppress(ZapError):
        await zap.upload(f"{name}.zst", "{}")


async def remove_additions(zap: ZapSession, borrowed: Borrowed) -> None:
    """Once nothing uses them any more. May run twice."""
    if borrowed.policy is not None:
        await _remove(zap, "ascan", "removeScanPolicy", scanPolicyName=borrowed.policy)
    if borrowed.rate_limit is not None:
        await _remove(zap, "network", "removeRateLimitRule", description=borrowed.rate_limit)
    if borrowed.script is not None:
        await remove_script(zap, borrowed.script)
    if borrowed.attacks:
        await _restore_excluded(zap, borrowed.excluded_parameters)
