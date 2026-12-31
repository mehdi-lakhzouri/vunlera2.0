# ruff: noqa: ARG002, N802, N803 -- the names and the parameters are those of the ZAP API.
"""What the active scanner of ZAP does, as the source of zaproxy 2.17.1 tells it, and the
add-ons network 0.34.0 and oast 0.27.0. A part of scan_stub.py.
"""

import re
from dataclasses import dataclass, field
from typing import Any

OK = {"Result": "OK"}
OPTIONS = {
    "ascan.MaxScanDurationInMins": "0",
    "ascan.MaxRuleDurationInMins": "0",
    "ascan.MaxAlertsPerRule": "0",
    "ascan.ThreadPerHost": "8",
    "ascan.HostPerScan": "2",
    "ascan.TargetParamsInjectable": "11",
    "ascan.TargetParamsEnabledRPC": "191",
    "ascan.HandleAntiCSRFTokens": "true",
    "ascan.ScanHeadersAllRequests": "false",
    "ascan.ScanNullJsonValues": "true",
    "ascan.AddQueryParam": "false",
    "ascan.EncodeCookieValues": "false",
    "ascan.InjectPluginIdInHeader": "false",
}


class ApiError(Exception):
    def __init__(self, code: str, status: int = 400) -> None:
        super().__init__(code)
        self.code = code
        self.status = status


def excluded(name: str, kind: int = 1, url: str = "*") -> dict[str, Any]:
    return {"parameter": name, "url": url, "type": {"id": str(kind), "name": "Any"}}


@dataclass
class AttackStub:
    # Those of zap_stub.py, by name.
    policies: dict[str, list[dict[str, Any]]] = field(
        default_factory=dict[str, list[dict[str, Any]]]
    )
    excluded: list[dict[str, Any]] = field(
        default_factory=lambda: [excluded("(?i)ASP.NET_SessionId"), excluded("(?i)PHPSESSID", 2)]
    )
    rate_limits: dict[str, dict[str, str]] = field(default_factory=dict[str, dict[str, str]])
    callbacks: str = "BOAST"
    callback_options: dict[str, str] = field(
        default_factory=lambda: {
            "localAddress": "0.0.0.0",
            "remoteAddress": "172.17.0.2",
            "port": "0",
        }
    )
    interactsh_options: list[dict[str, str]] = field(default_factory=list[dict[str, str]])
    # How many calls the attack asks for, then how many arrive, of the service in use. ZAP
    # counts them since it started. None: its statistics are off.
    asked_calls: int = 0
    received_calls: int = 0
    statistics: dict[str, int] | None = field(
        default_factory=lambda: {
            "stats.oast.callback.payloadsGenerated": 7,
            "stats.oast.callback.interactions": 3,
        }
    )

    # How many times an attack is asked for its status before it ends. None: never.
    attack_polls: int | None = 2
    ignores_attack_stop: bool = False
    # An alert for each, and an address that no spider found.
    attack_alerts: list[dict[str, str]] = field(default_factory=list[dict[str, str]])
    attack_requests: int = 40
    # The status that ZAP writes for the last rule: it says why when it was skipped.
    last_rule: str = "Complete"
    # A rule whose strength ZAP does not change, though it says so.
    stubborn: bool = False
    attacks: list[dict[str, Any]] = field(default_factory=list[dict[str, Any]])

    # Given by scan_stub.py
    mode: str = "attack"
    contexts: dict[str, dict[str, Any]] = field(default_factory=lambda: {"Default Context": {}})
    messages: list[str] = field(default_factory=list[str])
    raised: list[dict[str, str]] = field(default_factory=list[dict[str, str]])

    # The policies

    def _policy(self, name: str) -> list[dict[str, Any]]:
        if name not in self.policies:
            raise ApiError("does_not_exist")
        return self.policies[name]

    def _ascan_addScanPolicy(
        self, scanPolicyName: str, attackStrength: str, alertThreshold: str
    ) -> Any:
        if scanPolicyName in self.policies:
            raise ApiError("already_exists")
        template = next(iter(self.policies.values()))
        self.policies[scanPolicyName] = [
            rule | {"enabled": "true", "attackStrength": "DEFAULT", "alertThreshold": "DEFAULT"}
            for rule in template
        ]
        return OK

    def _ascan_disableAllScanners(self, scanPolicyName: str) -> Any:
        for rule in self._policy(scanPolicyName):
            rule |= {"enabled": "false", "alertThreshold": "OFF"}
        return OK

    def _ascan_enableScanners(self, ids: str, scanPolicyName: str) -> Any:
        for rule in self._policy(scanPolicyName):
            if rule["id"] in ids.split(","):
                rule |= {"enabled": "true", "alertThreshold": "DEFAULT"}
        return OK

    def _set(self, policy: str, rule: str, **value: str) -> Any:
        found = next((r for r in self._policy(policy) if r["id"] == rule), None)
        if found is None:
            raise ApiError("does_not_exist")
        if not self.stubborn:
            found |= value
        return OK

    def _ascan_setScannerAttackStrength(
        self,
        id: str,  # noqa: A002
        attackStrength: str,
        scanPolicyName: str,
    ) -> Any:
        return self._set(scanPolicyName, id, attackStrength=attackStrength)

    def _ascan_setScannerAlertThreshold(
        self,
        id: str,  # noqa: A002
        alertThreshold: str,
        scanPolicyName: str,
    ) -> Any:
        return self._set(scanPolicyName, id, alertThreshold=alertThreshold)

    def _ascan_removeScanPolicy(self, scanPolicyName: str) -> Any:
        self._policy(scanPolicyName)
        del self.policies[scanPolicyName]
        return OK

    # The excluded parameters, which ZAP numbers by their place

    def _ascan_excludedParams(self) -> Any:
        return {"excludedParams": [{"idx": str(i)} | p for i, p in enumerate(self.excluded)]}

    def _ascan_addExcludedParam(self, name: str, type: str, url: str) -> Any:  # noqa: A002
        re.compile(re.sub(r"\\Q(.*?)\\E", lambda found: re.escape(found[1]), name))
        self.excluded.append(excluded(name, int(type), url))
        return OK

    def _ascan_removeExcludedParam(self, idx: str) -> Any:
        if int(idx) >= len(self.excluded):
            raise ApiError("illegal_parameter")
        del self.excluded[int(idx)]
        return OK

    # The attack

    def _attack(self, context_id: str, policy: str, user: str | None) -> str:
        context = list(self.contexts.values())[-1]
        assert context_id == "2"
        if self.mode in {"safe", "protect"} and not context["scope"]:
            raise ApiError("mode_violation")
        rules = [rule for rule in self._policy(policy) if rule["enabled"] == "true"]
        if not self.messages:
            raise ApiError("missing_parameter")
        self.attacks.append(
            {
                "policy": policy,
                "rules": [dict(rule) for rule in rules],
                "user": user,
                "left": self.attack_polls,
                "options": {name: getattr(self, name) for name in ("callbacks", "mode")},
                "excluded": [parameter["parameter"] for parameter in self.excluded],
                "rate_limits": dict(self.rate_limits),
            }
        )
        self.messages.append(f"{self.messages[0].rstrip('/')}/about?id=%27")
        self.raised.extend(self.attack_alerts)
        self._call_back()
        return str(len(self.attacks) - 1)

    def _call_back(self) -> None:
        """The rules that only know the server of ZAP use it whatever the service is."""
        if self.statistics is None:
            return
        service = "interactsh" if self.asks_public_server else "callback"
        for name, more in (
            ("payloadsGenerated", self.asked_calls),
            ("interactions", self.received_calls),
        ):
            key = f"stats.oast.{service}.{name}"
            self.statistics[key] = self.statistics.get(key, 0) + more

    @property
    def asks_public_server(self) -> bool:
        return self.callbacks == "Interactsh"

    def _ascan_scan(self, contextId: str, recurse: str, scanPolicyName: str) -> Any:
        return {"scan": self._attack(contextId, scanPolicyName, None)}

    def _ascan_scanAsUser(
        self, contextId: str, userId: str, recurse: str, scanPolicyName: str
    ) -> Any:
        return {"scanAsUser": self._attack(contextId, scanPolicyName, userId)}

    def _ascan_status(self, scanId: str) -> Any:
        attack = self.attacks[int(scanId)]
        if attack["left"] is None:
            return {"status": "30"}
        attack["left"] = max(0, attack["left"] - 1)
        return {"status": "100" if attack["left"] == 0 else "60"}

    def _ascan_scans(self) -> Any:
        return {
            "scans": [
                {
                    "id": str(number),
                    "state": "FINISHED" if attack["left"] == 0 else "RUNNING",
                    "progress": "100" if attack["left"] == 0 else "60",
                    "reqCount": str(self.attack_requests),
                    "alertCount": "1",
                    "newAlertCount": "1",
                }
                for number, attack in enumerate(self.attacks)
            ]
        }

    def _ascan_scanProgress(self, scanId: str) -> Any:
        attack = self.attacks[int(scanId)]
        rules: list[dict[str, Any]] = []
        for index, rule in enumerate(attack["rules"]):
            is_last = index == len(attack["rules"]) - 1
            status = self.last_rule if is_last else "Complete"
            if attack["left"] != 0:
                status = "40%" if index == 0 else "Pending"
            cells = [rule["name"], rule["id"], "release", status, "120", "20", "1"]
            rules.append({"Plugin": cells})
        return {"scanProgress": ["http://app.lab:3000", {"HostProcess": rules}]}

    def _ascan_stopAllScans(self) -> Any:
        if not self.ignores_attack_stop:
            for attack in self.attacks:
                attack["left"] = 0
        return OK

    # The other add-ons

    def _network_addRateLimitRule(self, description: str, **rule: str) -> Any:
        self.rate_limits[description] = rule
        return OK

    def _network_removeRateLimitRule(self, description: str) -> Any:
        if self.rate_limits.pop(description, None) is None:
            raise ApiError("does_not_exist")
        return OK

    def _oast_getActiveScanService(self) -> Any:
        return {"getActiveScanService": self.callbacks}

    def _oast_setActiveScanService(self, name: str) -> Any:
        if not name:
            raise ApiError("missing_parameter")
        self.callbacks = "" if name == "None" else name
        return OK

    def _oast_getCallbackOptions(self) -> Any:
        return {"getCallbackOptions": self.callback_options}

    def _oast_setCallbackOptions(self, localAddress: str, remoteAddress: str, port: str) -> Any:
        if not (localAddress and remoteAddress and port):
            raise ApiError("missing_parameter")
        self.callback_options = {
            "localAddress": localAddress,
            "remoteAddress": remoteAddress,
            "port": port,
        }
        return OK

    def _oast_setInteractshOptions(self, server: str, pollInSecs: str, authToken: str) -> Any:
        # ZAP refuses an empty parameter.
        if not (server and pollInSecs and authToken):
            raise ApiError("missing_parameter")
        self.interactsh_options.append(
            {"server": server, "pollInSecs": pollInSecs, "authToken": authToken}
        )
        return OK

    def _stats_stats(self, keyPrefix: str) -> Any:
        if self.statistics is None:
            raise ApiError("disabled")
        found = {k: str(v) for k, v in self.statistics.items() if k.startswith(keyPrefix)}
        return {"stats": found}
