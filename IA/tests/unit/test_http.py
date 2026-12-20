"""Contract of the HTTP layer, on throwaway routes and without any service."""

import asyncio
import io
import json
from http import HTTPStatus
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI, Request
from pydantic import BaseModel

from app.core.config import load_settings
from app.core.exceptions import AppError, ErrorCode, register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import register_middleware
from app.core.responses import ApiResponse, success


class Item(BaseModel):
    name: str
    size: int


@pytest.fixture
def output():
    return io.StringIO()


@pytest.fixture
async def http(output):
    settings = load_settings(
        trusted_origins="https://app.vunlera.io",
        request_max_body_bytes=1024,
        request_timeout_seconds=0.3,
        log_format="json",
        log_level="INFO",
    )
    configure_logging(settings, output)
    app = FastAPI()
    register_middleware(app, settings)
    register_exception_handlers(app)

    @app.post("/items")
    async def create(item: Item) -> ApiResponse[Item]:
        return success(item)

    @app.post("/raw")
    async def raw(request: Request) -> ApiResponse[int]:
        return success(len(await request.body()))

    @app.get("/conflict")
    async def conflict() -> None:
        raise AppError(ErrorCode.CONFLICT, "Already there.", HTTPStatus.CONFLICT, {"id": 1})

    @app.get("/crash")
    async def crash() -> None:
        raise RuntimeError("password=hunter2")

    @app.get("/slow")
    async def slow() -> None:
        await asyncio.sleep(5)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://ia") as client:
        yield client


def assert_error(response: httpx.Response, status: int, code: str) -> dict:
    body = response.json()
    assert response.status_code == status
    assert set(body) == {"data", "meta", "error"}
    assert body["data"] is None
    assert set(body["error"]) == {"code", "message", "details"}
    assert body["error"]["code"] == code
    assert body["meta"]["requestId"] == response.headers["x-request-id"]
    return body["error"]


async def test_success_envelope(http):
    response = await http.post("/items", json={"name": "a", "size": 1})
    body = response.json()
    assert response.status_code == 200
    assert body["data"] == {"name": "a", "size": 1}
    assert body["error"] is None
    assert set(body["meta"]) == {"requestId", "timestamp"}
    assert body["meta"]["requestId"] == response.headers["x-request-id"]
    assert response.headers["x-content-type-options"] == "nosniff"


async def test_validation_errors_name_the_fields_without_the_values(http):
    response = await http.post("/items", json={"size": "hunter2"})
    error = assert_error(response, 400, "VALIDATION_ERROR")
    assert [item["field"] for item in error["details"]] == ["name", "size"]
    assert "hunter2" not in response.text


async def test_malformed_json(http):
    response = await http.post("/items", content="{", headers={"content-type": "application/json"})
    assert_error(response, 400, "VALIDATION_ERROR")


async def test_known_failures(http):
    error = assert_error(await http.get("/conflict"), 409, "CONFLICT")
    assert error == {"code": "CONFLICT", "message": "Already there.", "details": {"id": 1}}
    assert_error(await http.get("/nowhere"), 404, "NOT_FOUND")
    assert_error(await http.get("/items"), 405, "METHOD_NOT_ALLOWED")


async def test_an_unexpected_failure_reveals_nothing(http, output):
    response = await http.get("/crash")
    error = assert_error(response, 500, "INTERNAL_SERVER_ERROR")
    assert error["message"] == "An unexpected error occurred."
    assert "hunter2" not in response.text
    logged = output.getvalue()
    assert "RuntimeError" in logged
    assert "hunter2" not in logged
    assert response.headers["x-request-id"] in logged


async def test_body_size_is_limited(http):
    assert (await http.post("/raw", content=b"x" * 1024)).json()["data"] == 1024
    assert_error(await http.post("/raw", content=b"x" * 1025), 413, "PAYLOAD_TOO_LARGE")


@pytest.mark.parametrize("path", ["/raw", "/items"])
async def test_body_size_is_counted_without_content_length(http, path):
    async def chunks():
        for _ in range(3):
            yield b"x" * 512

    headers = {"content-type": "application/json"}
    response = await http.post(path, content=chunks(), headers=headers)
    assert "content-length" not in response.request.headers
    assert_error(response, 413, "PAYLOAD_TOO_LARGE")


async def test_slow_requests_are_stopped(http):
    assert_error(await http.get("/slow"), 504, "REQUEST_TIMEOUT")


async def test_request_ids_are_ours_and_correlation_ids_are_kept(http, output):
    sent = {"x-request-id": "forged-request-id", "x-correlation-id": "scan-42_abc.1"}
    response = await http.get("/nowhere?token=hunter2", headers=sent)
    UUID(response.headers["x-request-id"])
    assert response.headers["x-correlation-id"] == "scan-42_abc.1"
    line = json.loads(output.getvalue().splitlines()[-1])
    assert line["requestId"] == response.headers["x-request-id"]
    assert line["correlationId"] == "scan-42_abc.1"
    assert line["path"] == "/nowhere"


@pytest.mark.parametrize("value", ["short", "x" * 65, "has a space", "new%0aline", "é" * 10])
async def test_a_malformed_correlation_id_is_replaced(http, value):
    response = await http.get("/nowhere", headers={"x-correlation-id": value.encode()})
    assert response.headers["x-correlation-id"] == response.headers["x-request-id"]


async def test_only_trusted_origins_pass_cors(http):
    trusted = await http.get("/nowhere", headers={"origin": "https://app.vunlera.io"})
    assert trusted.headers["access-control-allow-origin"] == "https://app.vunlera.io"
    other = await http.get("/nowhere", headers={"origin": "https://evil.test"})
    assert "access-control-allow-origin" not in other.headers
