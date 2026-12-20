import httpx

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
