"""The active scanner of ZAP: it attacks what the spiders put in the site tree, inside one
context, with the rules of one policy.

Its limits are options of ZAP: see borrowing.py. Its status is a percentage, and is 100
only once it has stopped, for whatever reason.
"""

from dataclasses import dataclass
from typing import Any, cast

from app.integrations.zap.session import Visitor, ZapSession, unreadable

_STOPPED = 100
_FINISHED = "FINISHED"
_FIELDS = 7

# The flags of `TargetParamsInjectable`: where ZAP writes its attacks.
INPUTS = {
    "QUERY": 1,
    "POST_DATA": 2,
    "COOKIES": 4,
    "HEADERS": 8,
    "URL_PATH": 16,
    "PLAIN_BODY": 32,
}
# The flags of `TargetParamsEnabledRPC`: the bodies that it can take apart.
BODY_FORMATS = {"MULTIPART": 1, "XML": 2, "JSON": 4, "GWT": 8, "ODATA": 16, "DWR": 32}
# The types of an excluded parameter.
PARAMETER_TYPES = {
    "ANY": -1,
    "QUERY": 1,
    "POST_DATA": 2,
    "COOKIE": 4,
    "HEADER": 8,
    "URL_PATH": 16,
    "JSON": 37,
}


@dataclass(frozen=True, slots=True)
class AttackRule:
    host: str
    plugin_id: int
    name: str
    # "Complete", "Pending", a percentage, or why it was skipped.
    status: str
    seconds: int
    requests: int
    alerts: int

    @property
    def completed(self) -> bool:
        return self.status == "Complete"

    @property
    def waiting(self) -> bool:
        return self.status == "Pending"

    @property
    def running(self) -> bool:
        return self.status.endswith("%")

    @property
    def skipped(self) -> bool:
        """By a limit, by the user of ZAP, or because it does not apply."""
        return not (self.completed or self.waiting or self.running)


@dataclass(frozen=True, slots=True)
class AttackState:
    requests: int
    rules: list[AttackRule]


class ActiveScanner:
    def __init__(self, zap: ZapSession) -> None:
        self._zap = zap

    async def start(self, visitor: Visitor, policy: str) -> str:
        """Everything that the context has in the site tree. Returns the number of the scan."""
        name = "scan" if visitor.user_id is None else "scanAsUser"
        user = {} if visitor.user_id is None else {"userId": visitor.user_id}
        answer = await self._zap.action(
            "ascan",
            name,
            contextId=visitor.context_id,
            recurse="true",
            scanPolicyName=policy,
            **user,
        )
        # ZAP names its answer after the call.
        scan = answer.get(name)
        if not isinstance(scan, str) or not scan.isdigit():
            raise unreadable()
        return scan

    async def progress(self, scan: str) -> int | None:
        """A percentage. None: it stopped."""
        percentage = await self._zap.number("ascan", "status", scanId=scan)
        return None if percentage >= _STOPPED else max(0, percentage)

    async def all_ended(self) -> bool:
        scans = await self._zap.items("ascan", "scans")
        return all(str(scan.get("state")) == _FINISHED for scan in scans)

    async def state(self, scan: str) -> AttackState:
        try:
            requests = next(
                int(item["reqCount"])
                for item in await self._zap.items("ascan", "scans")
                if item["id"] == scan
            )
            rules = self._rules(await self._zap.items("ascan", "scanProgress", scanId=scan))
        except (StopIteration, KeyError, TypeError, ValueError):
            raise unreadable() from None
        return AttackState(requests, rules)

    @staticmethod
    def _rules(content: list[Any]) -> list[AttackRule]:
        """For each host: ZAP writes a list as [host, its rules, host, ...]."""
        found: list[AttackRule] = []
        host = ""
        for part in content:
            if not isinstance(part, dict):
                host = str(part)
                continue
            for rule in cast("dict[str, list[Any]]", part)["HostProcess"]:
                fields: list[Any] = rule["Plugin"]
                if len(fields) != _FIELDS:
                    raise ValueError
                name, number, _quality, status, milliseconds, requests, alerts = fields
                found.append(
                    AttackRule(
                        host=host[:300],
                        plugin_id=int(number),
                        name=str(name)[:200],
                        status=str(status)[:200],
                        seconds=round(int(milliseconds) / 1000),
                        requests=int(requests),
                        alerts=int(alerts),
                    )
                )
        return found
