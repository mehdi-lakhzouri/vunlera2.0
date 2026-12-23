from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from typing import Any
from uuid import uuid4

import asyncpg
import httpx
import pytest

from app.core.config import Settings, load_settings
from app.integrations.zap.rules import documentation
from tests.support.documentation_stub import DocumentationStub, documentation_stub
from tests.support.environment import RUNTIME_URL
from tests.support.processes import ROOT, run
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZAP_KEY, ZapStub, zap_stub

ACTOR = str(uuid4())
# Nothing listens there.
DEAD = "http://127.0.0.1:1"

type Call = Callable[..., Awaitable[httpx.Response]]


@pytest.fixture(scope="session", autouse=True)
def _tables(services: None) -> None:
    result = run("alembic", "-c", str(ROOT / "alembic.ini"), "upgrade", "head")
    assert result.returncode == 0, result.stderr


@pytest.fixture
def zap() -> Iterator[ZapStub]:
    with zap_stub() as running:
        yield running


@pytest.fixture
def docs(monkeypatch: pytest.MonkeyPatch) -> Iterator[DocumentationStub]:
    with documentation_stub() as running:
        monkeypatch.setattr(documentation, "_API", f"{running.url}/api")
        monkeypatch.setattr(documentation, "_FILES", f"{running.url}/files")
        yield running


@pytest.fixture
def settings(zap: ZapStub) -> Settings:
    return load_settings(zap_allowed_origins=f"{zap.url},{DEAD}")


@pytest.fixture
async def db() -> AsyncIterator[asyncpg.Connection]:
    connection = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
    await connection.execute("DELETE FROM zap_settings")
    yield connection
    await connection.close()


@pytest.fixture
def call(db: asyncpg.Connection, client: httpx.AsyncClient) -> Call:
    """backend-next, acting for an administrator."""

    async def send(method: str, path: str, body: Any = None) -> httpx.Response:
        headers = bearer(service_token(actorId=ACTOR))
        return await client.request(method, f"/api/v1/zap/{path}", json=body, headers=headers)

    return send


@pytest.fixture
def data(call: Call) -> Callable[..., Awaitable[dict[str, Any]]]:
    async def send(method: str, path: str, body: Any = None) -> dict[str, Any]:
        response = await call(method, path, body)
        assert response.status_code == 200, response.text
        return response.json()["data"]

    return send


@pytest.fixture
def configure(data: Any, zap: ZapStub) -> Callable[..., Awaitable[dict[str, Any]]]:
    async def put(**fields: Any) -> dict[str, Any]:
        return await data("PUT", "settings", {"baseUrl": zap.url, "apiKey": ZAP_KEY} | fields)

    return put
