from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from typing import Any
from uuid import uuid4

import asyncpg
import httpx
import pytest

from app.ai.credentials import CredentialCipher
from app.ai.providers import client as llm_client
from app.ai.service import LlmService
from app.core.config import Settings
from app.core.database import Database
from tests.support.environment import RUNTIME_URL
from tests.support.llm_stub import LlmStub, llm_stub
from tests.support.processes import ROOT, run
from tests.support.tokens import bearer, service_token

ACTOR = str(uuid4())
API_KEY = "sk-test-0123456789abcdef"
CHAT = {
    "contextWindow": 100_000,
    "maxOutputTokens": 4_000,
    "inputCostPerMillion": 1,
    "outputCostPerMillion": 2,
    "capabilities": {"structuredOutputs": True},
}

type Call = Callable[..., Awaitable[httpx.Response]]


@pytest.fixture(scope="session", autouse=True)
def _tables(services: None) -> None:
    result = run("alembic", "-c", str(ROOT / "alembic.ini"), "upgrade", "head")
    assert result.returncode == 0, result.stderr


@pytest.fixture
def stub() -> Iterator[LlmStub]:
    with llm_stub() as running:
        yield running


@pytest.fixture
async def db() -> AsyncIterator[asyncpg.Connection]:
    connection = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
    yield connection
    await connection.close()


@pytest.fixture(autouse=True)
async def _empty(db: asyncpg.Connection) -> None:
    for table in ("ai_usage_logs", "ai_model_profiles", "ai_models", "ai_providers"):
        await db.execute(f"DELETE FROM {table}")
    await db.execute(
        "UPDATE ai_policies SET daily_budget_usd = 5, monthly_budget_usd = 50,"
        " max_tokens_per_request = 50000, max_requests_per_minute = 30,"
        " max_concurrent_requests = 4, allowed_provider_ids = NULL, fallback_enabled = true,"
        " sensitive_data_redaction = true, enabled = true"
    )


@pytest.fixture
def call(client: httpx.AsyncClient) -> Call:
    """backend-next, acting for an administrator."""

    async def send(method: str, path: str, body: Any = None) -> httpx.Response:
        headers = bearer(service_token(actorId=ACTOR))
        return await client.request(method, f"/api/v1/ai/{path}", json=body, headers=headers)

    return send


async def created(response: Awaitable[httpx.Response]) -> dict[str, Any]:
    result = await response
    assert result.status_code in {200, 201}, result.text
    return result.json()["data"]


@pytest.fixture
def add_provider(call: Call, stub: LlmStub) -> Callable[..., Awaitable[dict[str, Any]]]:
    async def add(name: str = "Main", **fields: Any) -> dict[str, Any]:
        body = {
            "id": str(uuid4()),
            "name": name,
            "providerType": "OPENAI",
            "apiKey": API_KEY,
            "baseUrl": stub.url,
        }
        return await created(call("POST", "providers", body | fields))

    return add


@pytest.fixture
def add_model(call: Call) -> Callable[..., Awaitable[dict[str, Any]]]:
    async def add(provider: dict[str, Any], identifier: str, **fields: Any) -> dict[str, Any]:
        body = {
            "id": str(uuid4()),
            "providerId": provider["id"],
            "modelIdentifier": identifier,
            "displayName": identifier,
            **CHAT,
        }
        return await created(call("POST", "models", body | fields))

    return add


@pytest.fixture
async def service(settings: Settings) -> AsyncIterator[LlmService]:
    database = Database(settings)
    yield LlmService(database, CredentialCipher(settings.credential_encryption_key))
    await llm_client.close()
    await database.close()
