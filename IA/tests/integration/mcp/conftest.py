from collections.abc import Awaitable, Callable

import pytest
from fastapi import FastAPI

from app.core.config import Settings
from app.modules.mcp import catalog
from app.modules.mcp.catalog import Catalog
from app.modules.mcp.gateway import DocumentGateway
from tests.integration.tools.conftest import (
    _empty,
    _no_run,
    _tables,
    add_model,
    add_provider,
    api,
    call,
    data,
    db,
    gateway,
    limits,
    model,
    place,
    queue,
    stub,
    work,
)
from tests.support.mcp_server import FIXED, GUIDE, NOTES, documentary, hostile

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
    "gateway",
    "limits",
    "model",
    "place",
    "queue",
    "stub",
    "work",
]

type Documents = Callable[..., Awaitable[DocumentGateway]]


@pytest.fixture(autouse=True)
def _approved(monkeypatch):
    monkeypatch.setattr(catalog, "APPROVED", Catalog([GUIDE, NOTES, FIXED]))


@pytest.fixture(scope="session")
def server():
    with documentary() as url:
        yield url


@pytest.fixture
def enemy():
    with hostile() as server:
        yield server


@pytest.fixture
def documents(app: FastAPI, settings: Settings, gateway, server: str) -> Documents:
    """Those of a run which a worker holds."""

    async def of(
        allowed: frozenset[str] = frozenset({GUIDE.name, NOTES.name, FIXED.name}),
        urls: dict[str, str] | None = None,
        **run,
    ) -> DocumentGateway:
        tools = await gateway(**run)
        servers = {"sample": server} if urls is None else urls
        return DocumentGateway.of(
            app.state.resources.database,
            tools.run,
            allowed,
            settings.model_copy(update={"mcp_server_urls": servers}),
            tools,
        )

    return of
