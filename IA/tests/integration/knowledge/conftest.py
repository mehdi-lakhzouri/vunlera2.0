import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from fastapi import FastAPI
from qdrant_client import AsyncQdrantClient

from app.ai.service import LlmService, Origin
from app.core.config import Settings, load_settings
from app.core.credentials import CredentialCipher
from app.modules.agent_harness.tables import AgentRun
from app.modules.knowledge import router, sources
from app.modules.tools.contracts import Services, ToolPermission
from app.modules.tools.gateway import ToolGateway
from app.workers import tasks
from tests.integration.ai.conftest import (
    _empty,
    _tables,
    add_model,
    add_provider,
    call,
    created,
    db,
    stub,
)
from tests.integration.scans.conftest import place
from tests.integration.scans.test_findings import link, stored
from tests.integration.tools.conftest import seen
from tests.support.environment import TEST_QDRANT_URL
from tests.support.knowledge_stub import KnowledgeStub, meaning
from tests.support.tokens import bearer, service_token

__all__ = [
    "_empty",
    "_tables",
    "add_model",
    "add_provider",
    "call",
    "db",
    "link",
    "place",
    "seen",
    "stored",
    "stub",
]

ACTOR = str(uuid4())
SQL_GUIDE = (
    "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html"
)
SQL_ALERT, FRAME_ALERT = "40018", "10020-1"

type Knowledge = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture
def settings(monkeypatch) -> Settings:
    """Of the API and of the worker. The stub speaks as a provider outside."""
    settings = load_settings(qdrant_url=TEST_QDRANT_URL, agent_cloud_confidential_data=True)
    monkeypatch.setattr(tasks, "get_settings", lambda: settings)
    return settings


@pytest.fixture
async def qdrant() -> AsyncIterator[AsyncQdrantClient]:
    client = AsyncQdrantClient(url=TEST_QDRANT_URL, check_compatibility=False)
    for collection in (await client.get_collections()).collections:
        if collection.name.startswith("knowledge_"):
            await client.delete_collection(collection.name)
    yield client
    await client.close()


@pytest.fixture(autouse=True)
async def _no_knowledge(db: asyncpg.Connection, _empty: None, qdrant: AsyncQdrantClient) -> None:
    for table in ("knowledge_index", "knowledge_sources", "knowledge_passages", "agent_runs"):
        await db.execute(f"DELETE FROM {table}")


@pytest.fixture
async def alerts(db: asyncpg.Connection) -> None:
    """Two documented alerts of ZAP. Only the first one names a document."""
    await db.execute("DELETE FROM zap_rules")
    rows = (
        (40018, SQL_ALERT, "SQL Injection", "Data reaches a query.", 89, [f"{SQL_GUIDE}#top"]),
        (10020, FRAME_ALERT, "Missing header", "Set the X-Frame-Options header.", 1021, []),
    )
    for plugin, ref, name, solution, cwe, references in rows:
        await db.execute(
            "INSERT INTO zap_rules (alert_ref, plugin_id, plugin_name, name, rule_type, solution,"
            " cwe_id, reference_urls, documentation_url, documentation_version,"
            " zap_version, last_synced_at, created_at, updated_at)"
            " VALUES ($1, $2, $3, $3, 'ACTIVE', $4, $5, $6, $7, $8, '2.17.0', now(), now(), now())",
            *(ref, plugin, name, solution, cwe, json.dumps(references)),
            f"https://www.zaproxy.org/docs/alerts/{ref}/",
            "a" * 40,
        )


@pytest.fixture
def web(monkeypatch) -> KnowledgeStub:
    stub = KnowledgeStub()
    monkeypatch.setattr(sources, "web_client", stub.client)
    return stub


@pytest.fixture
def queue(monkeypatch) -> list[str]:
    """Instead of the broker."""
    sent: list[str] = []
    monkeypatch.setattr(router, "_enqueue", lambda sync_id: sent.append(str(sync_id)))
    return sent


@pytest.fixture
def choose(call, add_provider, add_model, stub) -> Callable[..., Awaitable[dict[str, Any]]]:
    """Another embedding model in the profile."""
    version = 0

    async def model(name: str = "text-embedding-3-small") -> dict[str, Any]:
        nonlocal version
        stub.embed = meaning
        provider = await add_provider(f"Provider of {name}")
        fields = {"modelType": "EMBEDDING", "maxOutputTokens": None, "capabilities": {}}
        added = await add_model(provider, name, **fields)
        profile = {"version": version, "primaryModelId": added["id"], "maxRetries": 0}
        await created(call("PUT", "profiles/EMBEDDING", profile))
        version += 1
        return added

    return model


@pytest.fixture
def api(client: httpx.AsyncClient) -> Callable[..., Awaitable[httpx.Response]]:
    async def send(method: str, path: str = "") -> httpx.Response:
        headers = bearer(service_token(actorId=ACTOR))
        return await client.request(method, f"/api/v1/knowledge{path}", headers=headers)

    return send


@pytest.fixture
def state(api) -> Knowledge:
    async def read() -> dict[str, Any]:
        response = await api("GET")
        assert response.status_code == 200, response.text
        return response.json()["data"]

    return read


@pytest.fixture
def update(api, state, queue, web, alerts) -> Knowledge:
    """The button, then a worker: in its own event loop, with its own connections."""

    async def run() -> dict[str, Any]:
        response = await api("POST", "/sync")
        assert response.status_code == 202, response.text
        await asyncio.to_thread(tasks.sync_knowledge.run, queue[-1])
        return await state()

    return run


@pytest.fixture
async def known(choose, update) -> dict[str, Any]:
    await choose()
    state = await update()
    assert state["error"] is None
    return state


@pytest.fixture
def guidance(client: httpx.AsyncClient, place) -> Knowledge:
    async def read(finding: str, project: str = place["projectId"], status: int = 200) -> Any:
        response = await client.get(
            f"/api/v1/findings/{finding}/guidance",
            headers=bearer(service_token(projectId=project)),
        )
        assert response.status_code == status, response.text
        return response.json()["data"]

    return read


@pytest.fixture
def gateway(app: FastAPI, client: httpx.AsyncClient, db: asyncpg.Connection, place):
    """That of a run which a worker holds."""

    async def of(settings: Settings | None = None) -> ToolGateway:
        run_id: UUID = uuid4()
        await db.execute(
            "INSERT INTO agent_runs (id, workflow, workflow_version, project_id, parameters,"
            " status) VALUES ($1, 'DOCUMENT_REVIEW', 1, $2, '{}', 'RUNNING')",
            run_id,
            place["projectId"],
        )
        resources = app.state.resources
        if settings:
            resources = type(resources)(
                settings, resources.database, resources.redis, resources.qdrant
            )
        async with resources.database.sessions() as session:
            run = await session.get_one(AgentRun, run_id)
        llm = LlmService(
            resources.database, CredentialCipher(resources.settings.credential_encryption_key)
        )
        return ToolGateway.of(
            resources.database,
            run,
            frozenset({"knowledge.search"}),
            frozenset({ToolPermission.KNOWLEDGE_READ}),
            10,
            Services(resources, llm, Origin()),
        )

    return of
