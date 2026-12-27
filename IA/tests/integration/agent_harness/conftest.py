import asyncio
import json
from collections.abc import Awaitable, Callable, Sequence
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest

from app.core.config import Settings, load_settings
from app.core.resources import Resources
from app.modules.agent_harness import router
from app.modules.agent_harness.runtime import run_agent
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
from tests.support.llm_stub import LlmStub
from tests.support.tokens import bearer, service_token

__all__ = ["_empty", "_tables", "add_model", "add_provider", "call", "db", "stub"]

ACTOR = str(uuid4())
CHECKPOINTS = ("checkpoints", "checkpoint_blobs", "checkpoint_writes")

type Data = Callable[..., Awaitable[dict[str, Any]]]
type Work = Callable[..., Awaitable[None]]


def review_model(request: dict[str, Any]) -> dict[str, Any]:
    """What a sensible model answers to the document review, always the same."""
    instructions, content = (message["content"] for message in request["messages"])
    if "check whether" in instructions:
        missing = ["Date", "Room"] if "usual room" in content else []
        return {"content": json.dumps({"missing_information": missing})}
    clarified = "clarification>" in content
    answer = {
        "summary": f"About the {'workshop' if clarified else content.split()[2]}.",
        "missing_information": [],
        "requires_review": "closed on Sundays" in content,
    }
    return {"content": json.dumps(answer)}


def step_of(request: dict[str, Any]) -> str:
    return "assess" if "check whether" in request["messages"][0]["content"] else "summarize"


@pytest.fixture(autouse=True)
async def _no_run(db: asyncpg.Connection, _empty: None) -> None:
    for table in ("agent_runs", *CHECKPOINTS):
        await db.execute(f"DELETE FROM {table}")


@pytest.fixture
async def model(call, add_provider, add_model, stub: LlmStub) -> dict[str, Any]:
    stub.model = review_model
    model = await add_model(await add_provider(), "gpt-4.1")
    profile = {"version": 0, "primaryModelId": model["id"], "maxOutputTokens": 4_000}
    await created(call("PUT", "profiles/FAST", profile | {"maxRetries": 0}))
    return model


@pytest.fixture
def api(client: httpx.AsyncClient) -> Callable[..., Awaitable[httpx.Response]]:
    async def send(method: str, path: str = "", body: Any = None, **claims: Any) -> httpx.Response:
        headers = bearer(service_token(**({"actorId": ACTOR} | claims)))
        return await client.request(method, f"/api/v1/agent-runs{path}", json=body, headers=headers)

    return send


@pytest.fixture
def data(api) -> Data:
    async def send(method: str, path: str = "", body: Any = None, **claims: Any) -> dict[str, Any]:
        response = await api(method, path, body, **claims)
        assert response.status_code in {200, 202}, response.text
        return response.json()["data"]

    return send


@pytest.fixture
def queue(monkeypatch) -> list[str]:
    """Instead of the broker."""
    sent: list[str] = []
    monkeypatch.setattr(router, "_enqueue", lambda run_id: sent.append(str(run_id)))
    return sent


@pytest.fixture
def start(data: Data, queue: list[str]) -> Callable[..., Awaitable[str]]:
    async def create(document: str = "COMPLETE", **claims: Any) -> str:
        run = await data("POST", "", run_body(document), **claims)
        assert run["status"] == "QUEUED"
        return run["id"]

    return create


def run_body(document: str = "COMPLETE", **fields: Any) -> dict[str, Any]:
    body = {
        "id": str(uuid4()),
        "workflow": "DOCUMENT_REVIEW",
        "parameters": {"document": document},
    }
    return body | fields


@pytest.fixture
def limits(monkeypatch) -> Callable[..., Settings]:
    """Changes the settings of the worker."""

    def change(**values: Any) -> Settings:
        settings = load_settings().model_copy(update=values)
        monkeypatch.setattr(tasks, "get_settings", lambda: settings)
        return settings

    return change


@pytest.fixture
def work() -> Work:
    """The task as a worker runs it: in its own event loop, with its own connections."""

    async def run(run_id: str) -> None:
        await asyncio.to_thread(tasks.run_agent.run, run_id)

    return run


async def work_together(runs: Sequence[str]) -> None:
    """Several runs in one process, which share its connections and its LiteLLM."""

    async def job(resources: Resources) -> None:
        await asyncio.gather(*(run_agent(resources, UUID(run)) for run in runs))

    await asyncio.to_thread(tasks._run, job)


async def checkpoints(db: asyncpg.Connection) -> int:
    return sum([await db.fetchval(f"SELECT count(*) FROM {table}") for table in CHECKPOINTS])
