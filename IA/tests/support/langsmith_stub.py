"""LangSmith on a local port. It keeps the bytes that it gets. No test calls the real one."""

import json
from collections.abc import Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

PROJECT = "11111111-1111-4111-8111-111111111111"
WORKSPACE = "22222222-2222-4222-8222-222222222222"


class LangSmithStub:
    def __init__(self) -> None:
        self.url = ""
        # Whole requests: the line, the headers and the body.
        self.received: list[bytes] = []
        self.written: list[tuple[str, Any]] = []
        # Consumed in order; the last one repeats.
        self.statuses = [202]
        self.readable = True

    @property
    def batches(self) -> list[list[dict[str, Any]]]:
        return [body["post"] for path, body in self.written if path == "/api/v1/runs/batch"]


@contextmanager
def langsmith_stub() -> Generator[LangSmithStub]:
    stub = LangSmithStub()

    class Handler(BaseHTTPRequestHandler):
        def _keep(self) -> bytes:
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            stub.received.append(f"{self.requestline}\n{self.headers}".encode() + body)
            return body

        def _answer(self, status: int, value: Any) -> None:
            data = json.dumps(value).encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self) -> None:
            stub.written.append((self.path, json.loads(self._keep())))
            status = stub.statuses.pop(0) if len(stub.statuses) > 1 else stub.statuses[0]
            self._answer(status, {"detail": "sk-leaked-key"})

        do_PATCH = do_POST  # noqa: N815

        def do_GET(self) -> None:
            self._keep()
            projects = [{"id": PROJECT, "tenant_id": WORKSPACE, "name": "any"}]
            self._answer(200 if stub.readable else 403, projects if stub.readable else {})

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    stub.url = f"http://127.0.0.1:{server.server_port}"
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield stub
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
