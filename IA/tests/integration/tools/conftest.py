from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from fastapi import FastAPI

from app.modules.agent_harness.tables import AgentRun
from app.modules.tools.catalog import REGISTRY
from app.modules.tools.contracts import ToolPermission
from app.modules.tools.gateway import ToolGateway
from tests.integration.agent_harness.conftest import (
    _empty,
    _no_run,
    add_model,
    add_provider,
    api,
    call,
    data,
    limits,
    model,
    queue,
    stub,
    work,
)
from tests.integration.scans.conftest import _tables, db, place
from tests.integration.scans.test_evidence import with_messages
from tests.integration.scans.test_findings import link, stored
from tests.integration.scans.test_import import body, reported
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
    "link",
    "model",
    "place",
    "queue",
    "stored",
    "stub",
    "work",
]

EVERY_TOOL = frozenset(tool.name for tool in REGISTRY.list_tools())
RULE = 10038

type Gateways = Callable[..., Awaitable[ToolGateway]]
type Seen = Callable[..., Awaitable[str]]


@pytest.fixture
def gateway(app: FastAPI, client: httpx.AsyncClient, db: asyncpg.Connection, place) -> Gateways:
    """That of a run which a worker holds."""

    async def of(
        project: str | None = place["projectId"],
        allowed: frozenset[str] = EVERY_TOOL,
        permissions: frozenset[ToolPermission] = frozenset(ToolPermission),
        max_calls: int = 10,
    ) -> ToolGateway:
        run_id = uuid4()
        await db.execute(
            "INSERT INTO agent_runs (id, workflow, workflow_version, project_id, parameters,"
            " status) VALUES ($1, 'DOCUMENT_REVIEW', 1, $2, '{}', 'RUNNING')",
            run_id,
            project,
        )
        database = app.state.resources.database
        async with database.sessions() as session:
            run = await session.get_one(AgentRun, run_id)
        return ToolGateway.of(database, run, allowed, permissions, max_calls)

    return of


@pytest.fixture
def seen(stored, link, db: asyncpg.Connection, place) -> Seen:
    """A finding of one alert."""

    async def add(project: str = place["projectId"], **alert: Any) -> str:
        target = place["targetId"] if project == place["projectId"] else str(uuid4())
        scan: UUID = await stored(alert, project=project, target=target)
        await link(scan)
        return str(
            await db.fetchval(
                "SELECT finding_id FROM finding_occurrences"
                " JOIN scan_alerts ON id = scan_alert_id WHERE scan_id = $1",
                scan,
            )
        )

    return add


@pytest.fixture
def proven(client: httpx.AsyncClient, db: asyncpg.Connection, place) -> Seen:
    """A finding whose request and answer are kept."""

    async def add(**message: str) -> str:
        response = await client.post(
            "/api/v1/scans/import",
            params={"targetId": place["targetId"]},
            json=body(reported(RULE, with_messages(**message))),
            headers=bearer(service_token(actorId=str(uuid4()), projectId=place["projectId"])),
        )
        assert response.status_code < 300, response.text
        return str(await db.fetchval("SELECT id FROM findings"))

    return add
