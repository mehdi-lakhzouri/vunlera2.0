# ruff: noqa: ARG002, N802, N803 -- the names and the parameters are those of the ZAP API.
"""What ZAP does during a scan, as its source tells it: zaproxy, and the add-ons
client 0.36.0, spider 0.20.0 and spiderAjax 23.33.0 of zap-extensions.

It checks its callers as ZAP does. It does not prove that ZAP behaves so.
"""

import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qsl, urlsplit

from app.integrations.zap.passive import SESSION_RULE
from tests.support import attack_stub
from tests.support.attack_stub import ApiError, AttackStub
from tests.support.import_stub import ImportStub
from tests.support.user_stub import UserStub

APP = "http://app.lab:3000"
SECRET = "hunter2-session-0123456789abcdef"
SCRIPTS = r"^http.*\.js(?:\?.*)?$"
STYLES = r"^http.*\.css(?:\?.*)?$"
FONTS = r"^http.*\.woff$"

OPTIONS = {
    "spider.MaxDepth": "5",
    "spider.MaxDuration": "0",
    "spider.ThreadCount": "2",
    "spider.MaxParseSizeBytes": "2621440",
    "spider.ProcessForm": "true",
    "spider.PostForm": "true",
    "spider.LogoutAvoidance": "false",
    "clientSpider.MaxDuration": "0",
    "clientSpider.MaxChildren": "0",
    "ajaxSpider.MaxDuration": "60",
    "ajaxSpider.MaxCrawlDepth": "10",
    "ajaxSpider.MaxCrawlStates": "0",
    "ajaxSpider.NumberOfBrowsers": "4",
    "ajaxSpider.BrowserId": "firefox-headless",
    "ajaxSpider.ScopeCheck": "Flexible",
    "ajaxSpider.LogoutAvoidance": "false",
    "pscan.scanOnlyInScope": "false",
    "pscan.maxAlertsPerRule": "0",
    "pscan.maxBodySizeInBytes": "0",
} | attack_stub.OPTIONS


def alert(rule: int = 10038, url: str = f"{APP}/", **fields: str) -> dict[str, str]:
    return {
        "pluginId": str(rule),
        "alertRef": str(rule),
        "name": f"Rule {rule}",
        "risk": "Medium",
        "confidence": "High",
        "cweid": "693",
        "wascid": "-1",
        "url": url,
        "method": "GET",
        "param": "",
        "attack": "",
        "evidence": "",
        "other": "",
        "description": "What ZAP says.",
        "messageId": "12",
    } | fields


@dataclass
class ScanStub(AttackStub, ImportStub, UserStub):
    # The application, and the network of the laboratory
    pages: list[str] = field(
        default_factory=lambda: [f"{APP}/", f"{APP}/about", f"{APP}/api/items"]
    )
    browser_pages: list[str] = field(default_factory=lambda: [f"{APP}/#/login", f"{APP}/profile"])
    clicked_pages: list[str] = field(default_factory=lambda: [f"{APP}/", f"{APP}/cart"])
    application_answers: bool = True

    # ZAP
    mode: str = "attack"
    options: dict[str, str] = field(default_factory=lambda: dict(OPTIONS))
    rules: dict[int, dict[str, str]] = field(
        default_factory=lambda: {
            10038: {"alertThreshold": "DEFAULT", "enabled": "true"},
            10020: {"alertThreshold": "OFF", "enabled": "false"},
            10010: {"alertThreshold": "HIGH", "enabled": "true"},
            SESSION_RULE: {"alertThreshold": "MEDIUM", "enabled": "true"},
        }
    )
    passive_enabled: bool = True
    contexts: dict[str, dict[str, Any]] = field(default_factory=lambda: {"Default Context": {}})
    messages: list[str] = field(default_factory=list[str])
    # Requested by nobody: only in the site tree.
    extra_sites: list[str] = field(default_factory=list[str])
    alerts: list[dict[str, str]] = field(default_factory=lambda: [alert()])
    raised: list[dict[str, str]] = field(default_factory=list[dict[str, str]])
    # Of the history, by number: what `message` tells of the alerts.
    history: dict[str, dict[str, str]] = field(default_factory=dict[str, dict[str, str]])
    queue: int = 0
    domains_always_in_scope: list[dict[str, str]] = field(default_factory=list[dict[str, str]])

    # How many times each spider is asked for its status before it ends. None: never.
    polls: int | None = 2
    queue_shrinks: bool = True
    ignores_stop: bool = False
    browser_starts: bool = True
    # What its browsers already showed: the client spider only follows what is new.
    client_map: set[str] = field(default_factory=set[str])
    # What the AJAX spider loads whatever the context, and whether it does.
    always_allowed: dict[str, bool] = field(
        default_factory=lambda: {SCRIPTS: True, STYLES: True, FONTS: False}
    )
    # Its pages, once it started. And whether somebody else uses it.
    ajax_scan: str | None = None
    ajax_busy: bool = False
    scans: dict[str, dict[str, Any]] = field(default_factory=dict[str, dict[str, Any]])
    ended: list[str] = field(default_factory=list[str])

    # Path to the number of times it fails, and to what happens before the answer.
    failures: dict[str, int] = field(default_factory=dict[str, int])
    hooks: dict[str, Callable[[], None]] = field(default_factory=dict[str, Callable[[], None]])
    delays: dict[str, float] = field(default_factory=dict[str, float])
    # Path to the number of times ZAP hangs up instead of answering.
    hang_ups: dict[str, int] = field(default_factory=dict[str, int])
    calls: list[tuple[str, dict[str, str]]] = field(
        default_factory=list[tuple[str, dict[str, str]]]
    )

    @property
    def called(self) -> list[str]:
        return [name for name, _ in self.calls]

    def post(self, path: str, body: str) -> tuple[int, Any]:
        _, _, component, kind, name, _ = path.split("/")
        params = dict(parse_qsl(body, keep_blank_values=True))
        call = f"{component}/{name}"
        self.calls.append((call, params))
        time.sleep(self.delays.get(call, 0))
        if hook := self.hooks.get(call):
            hook()
        if self.hang_ups.get(call, 0) > 0:
            self.hang_ups[call] -= 1
            return 0, {}
        if self.failures.get(call, 0) > 0:
            self.failures[call] -= 1
            return 500, {"code": "internal_error", "message": "Internal Error"}
        try:
            handler = getattr(self, f"_{component}_{name}", None)
            if handler:
                return 200, handler(**params)
            return 200, self._option(component, kind, name, params)
        except ApiError as error:
            return error.status, {"code": error.code, "message": error.code}

    # Options

    def _option(self, component: str, kind: str, name: str, params: dict[str, str]) -> Any:
        passive = {
            "setScanOnlyInScope": "scanOnlyInScope",
            "setMaxAlertsPerRule": "maxAlertsPerRule",
            "setMaxBodySizeInBytes": "maxBodySizeInBytes",
        }
        if component == "pscan" and (kind == "view" or name in passive):
            option = f"pscan.{passive.get(name, name)}"
        else:
            option = f"{component}.{name.removeprefix('setOption').removeprefix('option')}"
        if option not in self.options:
            raise ApiError("bad_action" if kind == "action" else "bad_view")
        if kind == "action":
            (self.options[option],) = params.values()
            return {"Result": "OK"}
        return {option.partition(".")[2]: self.options[option]}

    def _core_mode(self) -> Any:
        return {"mode": self.mode}

    def _core_setMode(self, mode: str) -> Any:
        self.mode = mode
        return {"Result": "OK"}

    # The session

    def _context_contextList(self) -> Any:
        return {"contextList": list(self.contexts)}

    def _context_newContext(self, contextName: str) -> Any:
        self.contexts[contextName] = {"include": [], "exclude": [], "scope": False}
        return {"contextId": "2"}

    def _context_includeInContext(self, contextName: str, regex: str) -> Any:
        self.contexts[contextName]["include"].append(regex)
        return {"Result": "OK"}

    def _context_excludeFromContext(self, contextName: str, regex: str) -> Any:
        self.contexts[contextName]["exclude"].append(regex)
        return {"Result": "OK"}

    def _context_setContextInScope(self, contextName: str, booleanInScope: str) -> Any:
        self.contexts[contextName]["scope"] = booleanInScope == "true"
        return {"Result": "OK"}

    def _matches(self, patterns: list[str], url: str) -> bool:
        quoted = (re.sub(r"\\Q(.*?)\\E", lambda m: re.escape(m[1]), p) for p in patterns)
        return any(re.fullmatch(pattern, url) for pattern in quoted)

    def _in_context(self, name: str, url: str) -> bool:
        context = self.contexts[name]
        return self._matches(context["include"], url) and not self._matches(context["exclude"], url)

    def _core_newSession(self, name: str, overwrite: str) -> Any:
        self.contexts = {"Default Context": {}}
        self.messages.clear()
        self.client_map.clear()
        self.ajax_scan = None
        self.raised.clear()
        self.queue = 0
        return {"Result": "OK"}

    def _core_numberOfMessages(self, baseurl: str) -> Any:
        return {"numberOfMessages": str(len(self.messages))}

    def _core_accessUrl(self, url: str, followRedirects: str) -> Any:
        if self.mode in {"safe", "protect"}:
            raise ApiError("mode_violation")
        if not self.application_answers:
            raise ApiError("internal_error", 500)
        self._request(url)
        document = {"responseBody": self.documents[url]} if url in self.documents else {}
        return {"accessUrl": [self._exchange(url) | document]}

    def _core_message(self, id: str) -> Any:  # noqa: A002
        # A new session forgets the alerts and their messages.
        if id not in self.history or not self.raised:
            raise ApiError("does_not_exist")
        return {"message": {"id": id, "type": "1", "note": ""} | self.history[id]}

    def _core_sites(self) -> Any:
        origins = {"://".join(urlsplit(url)[:2]) for url in self.messages}
        return {"sites": sorted(origins | set(self.extra_sites))}

    def _core_urls(self, baseurl: str) -> Any:
        return {"urls": list(dict.fromkeys(self.messages))}

    def _request(self, url: str) -> None:
        self.messages.append(url)
        self.queue += self.passive_enabled

    # The spiders

    def _start(self, kind: str, url: str, context: str, pages: list[str]) -> str:
        if self.mode == "protect" and not self.contexts[context]["scope"]:
            raise ApiError("mode_violation")
        if not self._in_context(context, url):
            raise ApiError("url_not_in_context")
        scan = str(len(self.scans))
        found = [page for page in pages if self._in_context(context, page)]
        self.scans[scan] = {"kind": kind, "left": self.polls, "pages": found}
        for page in found:
            self._request(page)
        return scan

    def _status(self, kind: str, scan: str) -> Any:
        if self.scans.get(scan, {}).get("kind") != kind:
            raise ApiError("does_not_exist" if kind == "spider" else "illegal_parameter")
        if scan in self.ended:
            return {"status": "100"}
        left = self.scans[scan]["left"]
        if left == 0:
            self.ended.append(scan)
            return {"status": "100"}
        if left is not None:
            self.scans[scan]["left"] = left - 1
        return {"status": "50"}

    def _stop(self, scan: str) -> Any:
        if scan not in self.scans:
            raise ApiError("illegal_parameter")
        if not self.ignores_stop:
            self.ended.append(scan)
        return {"Result": "OK"}

    def _spider_scan(self, url: str, contextName: str, **_: str) -> Any:
        return {"scan": self._start("spider", url, contextName, self.pages)}

    def _spider_scanAsUser(self, url: str, contextId: str, userId: str, **_: str) -> Any:
        assert (contextId, userId) == ("2", "7")
        return {"scanAsUser": self._start("spider", url, list(self.contexts)[-1], self.pages)}

    def _spider_status(self, scanId: str) -> Any:
        return self._status("spider", scanId)

    def _spider_stopAllScans(self) -> Any:
        for scan, content in self.scans.items():
            if content["kind"] == "spider":
                self._stop(scan)
        return {"Result": "OK"}

    def _spider_scans(self) -> Any:
        return {
            "scans": [
                {"id": scan, "state": "FINISHED" if scan in self.ended else "RUNNING"}
                for scan, content in self.scans.items()
                if content["kind"] == "spider"
            ]
        }

    def _spider_domainsAlwaysInScope(self) -> Any:
        return {"domainsAlwaysInScope": self.domains_always_in_scope}

    def _spider_fullResults(self, scanId: str) -> Any:
        found = [
            {"method": "GET", "url": url, "statusCode": "200", "processed": "true"}
            for url in self.scans[scanId]["pages"]
        ]
        ignored = {
            "method": "GET",
            "url": f"{APP}/logo.png",
            "statusCode": "",
            "processed": "false",
        }
        return {
            "fullResults": [
                {"urlsInScope": [*found, ignored]},
                {"urlsOutOfScope": ["http://elsewhere.example/"]},
                {"urlsIoError": []},
            ]
        }

    def _clientSpider_scan(
        self, url: str, contextName: str, scopeCheck: str, userName: str | None = None, **_: str
    ) -> Any:
        assert scopeCheck == "STRICT"
        pages = self.browser_pages if self.browser_starts else []
        if userName and not self.browser_signs_in(userName):
            pages = []
        pages = [page for page in pages if page not in self.client_map]
        self.client_map.update(pages)
        return {"scan": self._start("clientSpider", url, contextName, pages)}

    def _clientSpider_status(self, scanId: str) -> Any:
        return self._status("clientSpider", scanId)

    def _clientSpider_stop(self, scanId: str) -> Any:
        return self._stop(scanId)

    def _ajax_runs(self) -> bool:
        if self.ajax_scan is None:
            return self.ajax_busy
        return self._status("ajaxSpider", self.ajax_scan)["status"] != "100"

    def _ajaxSpider_scan(self, url: str = "", contextName: str = "", **_: str) -> Any:
        # ZAP checks this before what it was asked.
        if self._ajax_runs():
            raise ApiError("scan_in_progress")
        if not url:
            raise ApiError("missing_parameter")
        assert not any(self.always_allowed.values())
        assert self.options["ajaxSpider.ScopeCheck"].upper() == "STRICT"
        pages = self.clicked_pages if self.browser_starts else []
        self.ajax_scan = self._start("ajaxSpider", url, contextName, pages)
        return {"Result": "OK"}

    def _ajaxSpider_scanAsUser(self, url: str, contextName: str, userName: str, **_: str) -> Any:
        assert self.browser_signs_in(userName)
        return self._ajaxSpider_scan(url, contextName)

    def _ajaxSpider_stop(self) -> Any:
        if self.ajax_scan is not None:
            self._stop(self.ajax_scan)
        return {"Result": "OK"}

    def _ajax_pages(self) -> list[str]:
        return [] if self.ajax_scan is None else self.scans[self.ajax_scan]["pages"]

    def _ajaxSpider_numberOfResults(self) -> Any:
        return {"numberOfResults": str(len(self._ajax_pages()))}

    def _ajaxSpider_fullResults(self) -> Any:
        found = [{"method": "GET", "url": url, "statusCode": "200"} for url in self._ajax_pages()]
        blocked = {"method": "GET", "url": "http://elsewhere.example/x.js", "statusCode": "403"}
        return {"fullResults": {"inScope": found, "outOfScope": [blocked], "errors": []}}

    def _ajaxSpider_allowedResources(self) -> Any:
        return {
            "allowedResources": [
                {"regex": regex, "enabled": str(enabled).lower()}
                for regex, enabled in self.always_allowed.items()
            ]
        }

    def _ajaxSpider_setEnabledAllowedResource(self, regex: str, enabled: str) -> Any:
        if regex not in self.always_allowed:
            raise ApiError("does_not_exist")
        self.always_allowed[regex] = enabled == "true"
        return {"Result": "OK"}

    # The passive scanner

    def finds_tokens(self) -> bool:
        return self.passive_enabled and self.rules[SESSION_RULE]["enabled"] == "true"

    def _pscan_scanners(self) -> Any:
        return {
            "scanners": [
                {"id": str(rule), "name": f"Rule {rule}"} | state
                for rule, state in self.rules.items()
            ]
        }

    def _pscan_setEnabled(self, enabled: str) -> Any:
        self.passive_enabled = enabled == "true"
        return {"Result": "OK"}

    def _pscan_setScannerAlertThreshold(self, id: str, alertThreshold: str) -> Any:  # noqa: A002
        enabled = str(alertThreshold != "OFF").lower()
        self.rules[int(id)] = {"alertThreshold": alertThreshold, "enabled": enabled}
        return {"Result": "OK"}

    def _pscan_enableScanners(self, ids: str) -> Any:
        self.rules[int(ids)]["enabled"] = "true"
        return {"Result": "OK"}

    def _pscan_disableScanners(self, ids: str) -> Any:
        self.rules[int(ids)]["enabled"] = "false"
        return {"Result": "OK"}

    def _pscan_recordsToScan(self) -> Any:
        if self.queue and self.queue_shrinks:
            self.queue -= 1
        if self.queue == 0 and self.messages and not self.raised:
            self.raised = list(self.alerts)
        return {"recordsToScan": str(self.queue)}

    def _pscan_clearQueue(self) -> Any:
        self.queue = 0
        return {"Result": "OK"}

    def _alert_alertsSummary(self, baseurl: str) -> Any:
        counts: dict[str, int] = dict.fromkeys(("High", "Medium", "Low", "Informational"), 0)
        for raised in self.raised:
            if raised["risk"] in counts:
                counts[raised["risk"]] += 1
        return {"alertsSummary": counts}

    def _alert_alerts(self, baseurl: str, start: str, count: str, falsePositive: str) -> Any:
        first = int(start) - 1
        numbered = [raised | {"id": str(n)} for n, raised in enumerate(self.raised)]
        return {"alerts": numbered[first : first + int(count)]}
