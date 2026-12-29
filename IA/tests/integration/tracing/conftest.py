import json
from collections.abc import Awaitable, Callable, Iterator
from dataclasses import replace
from typing import Any
from uuid import UUID

import asyncpg
import httpx
import pytest
from fastapi import FastAPI

from app.modules.agent_harness.model_gateway import ModelGateway
from app.modules.tracing import langsmith
from app.workers import tasks
from tests.integration.agent_harness.conftest import (
    _empty,
    _no_run,
    _tables,
    add_model,
    add_provider,
    api,
    call,
    data,
    db,
    limits,
    model,
    queue,
    start,
    stub,
    work,
)
from tests.support.langsmith_stub import LangSmithStub, langsmith_stub
from tests.support.tokens import bearer, service_token

__all__ = [
    "_empty",
    "_no_run",
    "_tables",
    "add_model",
    "add_provider",
    "api",
    "call",
    "data",
    "db",
    "limits",
    "model",
    "queue",
    "start",
    "stub",
    "work",
]

KEY = "lsv2_sk_made-up-for-the-tests"

type Traces = Callable[[str], Awaitable[list[dict[str, Any]]]]


@pytest.fixture
def traces(db: asyncpg.Connection) -> Traces:
    """The executions of a run, with their spans in the order of time."""

    async def read(run: str) -> list[dict[str, Any]]:
        found = await db.fetch(
            "SELECT * FROM agent_traces WHERE run_id = $1 ORDER BY started_at, id", UUID(run)
        )
        result: list[dict[str, Any]] = []
        for trace in found:
            spans = await db.fetch(
                "SELECT * FROM agent_spans WHERE trace_id = $1 ORDER BY id", trace["id"]
            )
            told = [dict(span) | {"details": json.loads(span["details"])} for span in spans]
            result.append(dict(trace) | {"spans": told})
        return result

    return read


def tree(trace: dict[str, Any], parent: UUID | None = None) -> list[Any]:
    """[kind, name, status, children] of each span."""
    children = sorted(
        (span for span in trace["spans"] if span["parent_id"] == parent),
        key=lambda span: span["started_at"],
    )
    return [
        [span["kind"], span["name"], span["status"], tree(trace, span["id"])] for span in children
    ]


@pytest.fixture
def lost_database(monkeypatch) -> None:
    """The connection breaks once, when the run asks for the summary."""
    ask, broken = ModelGateway.ask, []

    async def fail_once(self, profile, context, schema):
        if "summarise a document" in context.task and not broken:
            broken.append(True)
            raise ConnectionError("password=hunter2")
        return await ask(self, profile, context, schema)

    monkeypatch.setattr(ModelGateway, "ask", fail_once)


@pytest.fixture
def activity(client: httpx.AsyncClient) -> Callable[..., Awaitable[Any]]:
    async def read(path: str = "", status: int = 200) -> Any:
        response = await client.get(
            f"/api/v1/agent-activity{path}", headers=bearer(service_token())
        )
        assert response.status_code == status, response.text
        return response.json()["data"]

    return read


@pytest.fixture
def remote(monkeypatch) -> Iterator[LangSmithStub]:
    with langsmith_stub() as running:
        monkeypatch.setitem(langsmith._API, "us", running.url)
        yield running


@pytest.fixture
def asked(monkeypatch) -> list[dict[str, Any]]:
    """The exports that were queued, instead of the broker."""
    sent: list[dict[str, Any]] = []
    monkeypatch.setattr(tasks.export_traces, "apply_async", lambda **options: sent.append(options))
    return sent


@pytest.fixture
def exporting(app: FastAPI, client, limits, asked, remote) -> Callable[..., None]:
    """For the worker and for the API."""

    def turn_on(**values: Any) -> None:
        settings = limits()
        key = type(settings.service_auth_secret)(KEY)
        settings = limits(langsmith_export=True, langsmith_api_key=key, **values)
        app.state.resources = replace(app.state.resources, settings=settings)

    return turn_on
