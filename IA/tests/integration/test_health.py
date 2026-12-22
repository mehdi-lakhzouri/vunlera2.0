import functools
from types import SimpleNamespace

import httpx

from app.ai.providers import client as llm_client
from app.core.config import load_settings
from app.main import create_app, lifespan

DEAD = "127.0.0.1:1"


async def get_ready(**overrides) -> httpx.Response:
    app = create_app(load_settings(**overrides))
    transport = httpx.ASGITransport(app=app)
    async with lifespan(app), httpx.AsyncClient(transport=transport, base_url="http://ia") as http:
        assert (await http.get("/api/v1/health/live")).status_code == 200
        return await http.get("/api/v1/health/ready")


async def test_live(client):
    response = await client.get("/api/v1/health/live")
    assert response.status_code == 200
    assert response.json()["data"] == {"status": "ok"}


async def test_ready():
    response = await get_ready()
    assert response.status_code == 200
    assert response.json()["data"] == {
        "status": "ok",
        "details": {"database": {"status": "up"}, "redis": {"status": "up"}},
    }


async def test_not_ready_without_postgresql():
    response = await get_ready(database_url=f"postgresql://app:hunter2@{DEAD}/x")
    error = response.json()["error"]
    assert response.status_code == 503
    assert error["code"] == "SERVICE_UNAVAILABLE"
    assert error["details"] == {"database": {"status": "down"}, "redis": {"status": "up"}}
    assert "hunter2" not in response.text


async def test_not_ready_without_redis():
    response = await get_ready(redis_url=f"redis://{DEAD}/15")
    assert response.status_code == 503
    assert response.json()["error"]["details"]["redis"] == {"status": "down"}


async def test_qdrant_is_reported_but_does_not_block():
    response = await get_ready(qdrant_url=f"http://{DEAD}")
    assert response.status_code == 200
    assert response.json()["data"]["details"]["qdrant"] == {"status": "down"}


def _fake_litellm(calls: list[str], *, fail: bool = False):
    """Stands in for the import, with what closing the service touches."""

    @functools.lru_cache
    def load() -> SimpleNamespace:
        calls.append("import")
        if fail:
            raise ImportError("broken install")

        async def close_clients() -> None:
            calls.append("close")

        return SimpleNamespace(
            close_litellm_async_clients=close_clients,
            in_memory_llm_clients_cache=SimpleNamespace(flush_cache=lambda: None),
        )

    return load


async def test_loads_litellm_while_starting(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(llm_client, "_import_litellm", _fake_litellm(calls))
    response = await get_ready()
    assert response.status_code == 200
    # Imported once at startup, so no request waits for it; closed at shutdown.
    assert calls == ["import", "close"]


async def test_starts_even_if_litellm_cannot_load(monkeypatch, capsys):
    calls: list[str] = []
    monkeypatch.setattr(llm_client, "_import_litellm", _fake_litellm(calls, fail=True))
    response = await get_ready()
    assert response.status_code == 200
    assert calls == ["import"]
    assert "LiteLLM could not be preloaded" in capsys.readouterr().out
