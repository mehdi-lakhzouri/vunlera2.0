"""A provider on a local port, speaking the protocol it is called with.

No test calls a real provider.
"""

import json
import time
from collections.abc import Callable, Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

USAGE = {"prompt_tokens": 1000, "completion_tokens": 500, "total_tokens": 1500}

_KEY_HEADERS = ("Authorization", "x-api-key", "x-goog-api-key")


class LlmStub:
    """`replies` are consumed in order; the last one repeats. `model` replaces them."""

    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.replies: list[dict[str, Any]] = [{}]
        self.url = ""
        self.model: Callable[[dict[str, Any]], dict[str, Any]] | None = None
        self.embed: Callable[[str], list[float]] = lambda _text: [0.1, 0.2]

    def script(self, *replies: dict[str, Any]) -> None:
        self.replies = list(replies)

    def next_reply(self, request: dict[str, Any]) -> dict[str, Any]:
        if self.model:
            return self.model(request)
        return self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]


def _body(
    stub: LlmStub, path: str, reply: dict[str, Any], request: dict[str, Any]
) -> dict[str, Any]:
    if reply.get("status", 200) != 200:
        # Providers do quote the key and the prompt in their errors.
        return {"error": {"message": f"refused sk-leaked-key {request}", "type": "error"}}
    if path.endswith("/embeddings"):
        data = [
            {"object": "embedding", "index": i, "embedding": stub.embed(text)}
            for i, text in enumerate(request["input"])
        ]
        usage = {"prompt_tokens": 1000, "total_tokens": 1000}
        return {"object": "list", "data": data, "model": request["model"], "usage": usage}
    if path.endswith("/messages"):
        return {
            "id": "stub",
            "type": "message",
            "role": "assistant",
            "model": request["model"],
            "content": [{"type": "text", "text": "OK"}],
            "stop_reason": "end_turn",
            "usage": {"input_tokens": 1000, "output_tokens": 500},
        }
    if path.endswith(":generateContent"):
        thought = reply.get("reasoning", "")
        parts = [{"text": thought, "thought": True}] if thought else []
        content = {"role": "model", "parts": [*parts, {"text": "OK"}]}
        thinking = {"thoughtsTokenCount": 300} if thought else {}
        return {
            "candidates": [{"content": content, "finishReason": "STOP", "index": 0}],
            "usageMetadata": {
                "promptTokenCount": 1000,
                "candidatesTokenCount": 500,
                "totalTokenCount": 1500 + sum(thinking.values()),
                **thinking,
            },
        }
    message = {"role": "assistant", "content": reply.get("content", "OK")}
    if "reasoning" in reply:  # The field of Ollama.
        message["reasoning"] = reply["reasoning"]
    choice = {"index": 0, "message": message, "finish_reason": reply.get("finish", "stop")}
    return {
        "id": "stub",
        "object": "chat.completion",
        "created": 1,
        "model": request["model"],
        "choices": [choice],
        "usage": USAGE,
    }


@contextmanager
def llm_stub() -> Generator[LlmStub]:
    stub = LlmStub()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

        def do_POST(self) -> None:
            request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            headers = (self.headers[name] for name in _KEY_HEADERS)
            stub.requests.append({"key": next(filter(None, headers), None), **request})
            reply = stub.next_reply(request)
            time.sleep(reply.get("delay", 0))
            payload = json.dumps(_body(stub, self.path, reply, request)).encode()
            try:
                self.send_response(reply.get("status", 200))
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
            except ConnectionError:
                pass  # The caller gave up: that is what the test wanted.

    class Server(ThreadingHTTPServer):
        request_queue_size = 64  # Parallel calls connect at the same moment.

    server = Server(("127.0.0.1", 0), Handler)
    thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
    thread.start()
    stub.url = f"http://127.0.0.1:{server.server_port}/v1"
    try:
        yield stub
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
