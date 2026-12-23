"""The two GitHub hosts of the ZAP documentation, on one local port."""

import json
from collections import Counter
from collections.abc import Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

FOLDER = "site/content/docs/alerts"
VERSION = "a" * 40


def page(
    title: str, *, add_on: str = "pscanrules", body: str = "What it is.", **fields: Any
) -> str:
    """The format of https://github.com/zaproxy/zaproxy-website."""
    front_matter = {
        "title": title,
        "type": "alert",
        "risk": "Medium",
        "solution": "Fix it.",
        "references": ["https://example.org/a"],
        "cwe": 693,
        "wasc": 15,
        "alerttags": ["OWASP_2021_A05"],
        "code": f"https://github.com/zaproxy/zap-extensions/blob/main/addOns/{add_on}/src/X.java",
        "help": "https://www.zaproxy.org/docs/desktop/addons/rules/#id",
    } | fields
    lines = [f"{name}: {json.dumps(value)}" for name, value in front_matter.items()]
    return "\n".join(["---", *lines, "---", body])


class DocumentationStub:
    def __init__(self) -> None:
        self.url = ""
        self.version = VERSION
        self.files = {
            "_index": "---\ntitle: Alerts\n---\n",
            "10038": page("CSP Header Not Set", type="alertset"),
            "10038-1": page("CSP Header Not Set"),
            "10038-2": page("Obsolete CSP Header", risk="Low"),
            "10038-10": page("CSP Report-Only Header", risk="Info", cwe=None),
            "40012": page(
                "Cross Site Scripting (Reflected)", add_on="ascanrules", risk="High", cwe=79
            ),
            "10020": page("Not installed"),
        }
        # Part of the path to the statuses answered first.
        self.faults: dict[str, list[int]] = {}
        self.truncated = False
        self.requests: list[tuple[str, dict[str, str]]] = []

    @property
    def read(self) -> Counter[str]:
        """How often each file was downloaded."""
        paths = (path for path, _ in self.requests if path.endswith(".md"))
        return Counter(path.rpartition("/")[2] for path in paths)

    def answer(self, path: str) -> tuple[int, str]:
        for part, statuses in self.faults.items():
            if part in path and statuses:
                return statuses.pop(0), "{}"
        if path == f"/api/commits?path={FOLDER}&sha=main&per_page=1":
            return 200, json.dumps([{"sha": self.version}])
        if path == f"/api/git/trees/{self.version}:{FOLDER}":
            tree = [{"path": f"{name}.md", "type": "blob"} for name in self.files]
            return 200, json.dumps({"tree": tree, "truncated": self.truncated})
        folder, _, name = path.rpartition("/")
        content = self.files.get(name.removesuffix(".md"))
        if folder != f"/files/{self.version}/{FOLDER}" or content is None:
            return 404, "Not found"
        return 200, content


@contextmanager
def documentation_stub() -> Generator[DocumentationStub]:
    stub = DocumentationStub()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

        def do_GET(self) -> None:
            stub.requests.append((self.path, dict(self.headers)))
            status, content = stub.answer(self.path)
            payload = content.encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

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
