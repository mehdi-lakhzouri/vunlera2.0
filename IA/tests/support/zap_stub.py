"""A ZAP on a local port. Hangs up on a wrong key, as the real one does."""

import json
import time
from collections.abc import Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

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


class ZapStub:
    def __init__(self) -> None:
        self.url = ""
        self.key = ZAP_KEY
        self.version: Any = "2.17.1"
        self.add_ons: Any = [add_on(name) for name in [*ESSENTIAL, "openapi"]]
        self.active_rules: Any = [
            active_rule(40012, "Cross Site Scripting (Reflected)", 79, 8),
            active_rule(50000, "Script Active Scan Rules"),
        ]
        self.passive_rules: Any = [rule(10038, "Content Security Policy (CSP) Header Not Set")]
        # Path prefix to what happens instead: {status, body, headers, delay, close}.
        self.faults: dict[str, dict[str, Any]] = {}
        self.requests: list[tuple[str, str | None]] = []
        self.requires_key = True


@contextmanager
def zap_stub() -> Generator[ZapStub]:
    stub = ZapStub()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

        def do_GET(self) -> None:
            key = self.headers["X-ZAP-API-Key"]
            stub.requests.append((self.path, key))
            fault = next((f for p, f in stub.faults.items() if self.path == p), {})
            time.sleep(fault.get("delay", 0))
            is_api = self.path.startswith("/JSON/")
            if fault.get("close") or (is_api and stub.requires_key and key != stub.key):
                self.close_connection = True
                return
            if self.path == "/JSON/core/view/version/":
                body: Any = {"version": stub.version}
            elif self.path == "/JSON/autoupdate/view/installedAddons/":
                body = {"installedAddons": stub.add_ons}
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
    thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
    thread.start()
    stub.url = f"http://127.0.0.1:{server.server_port}"
    try:
        yield stub
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
