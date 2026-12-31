"""A ZAP on a local port. Hangs up on a wrong key, as the real one does."""

import json
import ssl
import time
from collections.abc import Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any
from urllib.parse import parse_qs, urlsplit

from pydantic import SecretStr

from tests.support.scan_stub import ScanStub
from tests.support.sign_in_stub import SignInStub

ZAP_KEY = "zap-test-key-0123456789"
ESSENTIAL = ["spider", "pscan", "pscanrules", "ascanrules"]


def add_on(identifier: str) -> dict[str, str]:
    """The fields of ZAP 2.17, where every value is text."""
    return {
        "id": identifier,
        "name": identifier.title(),
        "version": "1.0.0",
        "status": "release",
        "installationStatus": "INSTALLED",
        "file": f"/zap/plugin/{identifier}.zap",
        "changes": "<h3>Changed</h3>",
        "mandatory": "false",
    }


def rule(identifier: int, name: str, **fields: str) -> dict[str, str]:
    """What both kinds of scanners have in common, as text too."""
    return {
        "id": str(identifier),
        "name": name,
        "enabled": "true",
        "alertThreshold": "DEFAULT",
        "quality": "release",
        "status": "release",
    } | fields


def active_rule(identifier: int, name: str, cwe: int = 0, wasc: int = 0) -> dict[str, Any]:
    return rule(identifier, name, cweId=str(cwe), wascId=str(wasc), policyId="4") | {
        "dependencies": []
    }


def policy_rule(
    identifier: int, enabled: bool = True, depends_on: tuple[int, ...] = (), **fields: str
) -> dict[str, Any]:
    """An active rule, as a policy sets it. ZAP answers in no particular order."""
    return (
        active_rule(identifier, f"Rule {identifier}")
        | {
            "enabled": str(enabled).lower(),
            "attackStrength": "DEFAULT",
            "alertThreshold": "DEFAULT" if enabled else "OFF",
            "dependencies": [str(other) for other in depends_on],
            "allDependenciesAvailable": "true",
        }
        | fields
    )


class ZapStub:
    def __init__(self) -> None:
        self.url = ""
        self.key = ZAP_KEY
        self.version: Any = "2.17.1"
        self.add_ons: Any = [add_on(name) for name in [*ESSENTIAL, "openapi"]]
        # Of its marketplace, with the latest versions. None: no internet.
        self.marketplace: list[dict[str, str]] | None = None
        self.active_rules: Any = [
            active_rule(40012, "Cross Site Scripting (Reflected)", 79, 8),
            active_rule(50000, "Script Active Scan Rules"),
        ]
        self.passive_rules: Any = [rule(10038, "Content Security Policy (CSP) Header Not Set")]
        self.policies: dict[str, Any] = {
            "Default Policy": [policy_rule(50000), policy_rule(40012)],
            "API": [policy_rule(40012, attackStrength="HIGH"), policy_rule(50000, enabled=False)],
            "Team": [policy_rule(40012, enabled=False), policy_rule(50000)],
        }
        # Path prefix to what happens instead: {status, body, headers, delay, close}.
        self.faults: dict[str, dict[str, Any]] = {}
        self.requests: list[tuple[str, str | None]] = []
        self.requires_key = True
        self.secret = SecretStr(ZAP_KEY)
        # One of them answers the POST requests.
        self.sign_in: SignInStub | None = None
        self.scan: ScanStub | None = None

    def updates(self) -> list[dict[str, str]]:
        here = {found["id"]: found["version"] for found in self.add_ons}
        return [
            found
            for found in self.marketplace or []
            if here.get(found["id"], found["version"]) != found["version"]
        ]


@contextmanager
def zap_stub(certificate: tuple[Path, Path] | None = None) -> Generator[ZapStub]:
    stub = ZapStub()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

        def do_POST(self) -> None:
            form = self.rfile.read(int(self.headers["Content-Length"])).decode()
            stub.requests.append((self.path, self.headers["X-ZAP-API-Key"]))
            answering = stub.scan or stub.sign_in
            if answering is None or self.headers["X-ZAP-API-Key"] != stub.key:
                self.close_connection = True
                return
            status, body = answering.post(self.path, form)
            if status == 0:
                self.close_connection = True
                return
            payload = (body if isinstance(body, str) else json.dumps(body)).encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self) -> None:  # noqa: PLR0912
            key = self.headers["X-ZAP-API-Key"]
            stub.requests.append((self.path, key))
            path, query = urlsplit(self.path)[2:4]
            policy = parse_qs(query).get("scanPolicyName", [None])[0]
            fault: dict[str, Any] = stub.faults.get(path, {})
            time.sleep(fault.get("delay", 0))
            is_api = self.path.startswith("/JSON/")
            if fault.get("close") or (is_api and stub.requires_key and key != stub.key):
                self.close_connection = True
                return
            if self.path == "/JSON/core/view/version/":
                body: Any = {"version": stub.version}
            elif self.path == "/JSON/autoupdate/view/installedAddons/":
                body = {"installedAddons": stub.add_ons}
            elif self.path == "/JSON/autoupdate/view/marketplaceAddons/":
                body = {"marketplaceAddons": stub.marketplace or []}
            elif self.path == "/JSON/autoupdate/view/updatedAddons/":
                body = {"updatedAddons": stub.updates()}
            elif self.path == "/JSON/ascan/view/scanPolicyNames/":
                body = {"scanPolicyNames": list(stub.policies)}
            elif policy is not None and policy not in stub.policies:
                fault = {"status": 400}
                body = {"code": "does_not_exist", "message": "Does Not Exist"}
            elif policy is not None:
                body = {"scanners": stub.policies[policy]}
            elif self.path == "/JSON/ascan/view/scanners/":
                body = {"scanners": stub.active_rules}
            elif self.path == "/JSON/pscan/view/scanners/":
                body = {"scanners": stub.passive_rules}
            else:
                body = "Welcome to ZAP"
            payload = fault.get("body", json.dumps(body)).encode()
            try:
                self.send_response(fault.get("status", 200))
                for name, value in fault.get("headers", {}).items():
                    self.send_header(name, value)
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
            except ConnectionError:
                pass  # The caller gave up: that is what the test wanted.

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    if certificate:
        context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
        context.load_cert_chain(*certificate)
        server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
    thread.start()
    stub.url = f"{'https' if certificate else 'http'}://127.0.0.1:{server.server_port}"
    try:
        yield stub
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
