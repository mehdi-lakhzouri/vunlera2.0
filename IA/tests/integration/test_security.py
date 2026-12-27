import time
from uuid import uuid4

import httpx
import pytest

from app.core.config import load_settings
from app.main import create_app, lifespan
from tests.support.environment import SERVICE_SECRET
from tests.support.tokens import bearer, service_token

IDENTITY = "/api/v1/identity"


async def test_a_signed_call_is_accepted(client):
    actor, project = str(uuid4()), str(uuid4())
    token = service_token(actorId=actor, projectId=project)
    response = await client.get(IDENTITY, headers=bearer(token))
    assert response.status_code == 200
    assert response.json()["data"] == {
        "service": "vunlera-backend",
        "actorId": actor,
        "projectId": project,
    }


async def test_a_token_works_once(client):
    headers = bearer(service_token())
    assert (await client.get(IDENTITY, headers=headers)).status_code == 200
    assert (await client.get(IDENTITY, headers=headers)).status_code == 401


@pytest.mark.parametrize(
    "claims",
    [
        {"secret": "another-secret-with-more-than-32-characters"},
        {"iss": "someone-else"},
        {"aud": "vunlera-backend"},
        {"exp": int(time.time()) - 60},
        # Written when the suite starts, which may be long before this test.
        {"iat": int(time.time()) + 86_400, "exp": int(time.time()) + 86_430},
        {"exp": int(time.time()) + 3600},
        {"exp": None},
        {"iat": None},
        {"jti": None},
        {"jti": "short"},
        {"actorId": "not-a-uuid"},
    ],
    ids=str,
)
async def test_a_bad_token_is_refused_without_a_reason(client, claims):
    response = await client.get(IDENTITY, headers=bearer(service_token(**claims)))
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json()["error"] == {
        "code": "UNAUTHORIZED",
        "message": "A valid service token is required.",
        "details": None,
    }


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Basic dTpw"},
        bearer("eyJhbGciOiJub25lIn0.e30."),  # {"alg": "none"}
        {"Cookie": "vunlera.session_token=abc"},
    ],
)
async def test_nothing_else_opens_the_api(client, headers):
    assert (await client.get(IDENTITY, headers=headers)).status_code == 401


async def test_every_route_but_the_probes_is_closed(app, client):
    checked = 0
    for path, operations in app.openapi()["paths"].items():
        if path.startswith("/api/v1/health/"):
            continue
        for method in operations:
            response = await client.request(method, path)
            assert response.status_code == 401, f"{method} {path}"
            checked += 1
    assert checked > 0


async def call(token: str, **overrides) -> httpx.Response:
    app = create_app(load_settings(**overrides))
    transport = httpx.ASGITransport(app=app)
    async with lifespan(app), httpx.AsyncClient(transport=transport, base_url="http://ia") as http:
        return await http.get(IDENTITY, headers=bearer(token))


async def test_the_previous_secret_works_during_a_rotation():
    new = "the-new-secret-with-more-than-32-characters"
    rotation = {"service_auth_secret": new, "service_auth_previous_secret": SERVICE_SECRET}
    assert (await call(service_token(new), **rotation)).status_code == 200
    assert (await call(service_token(), **rotation)).status_code == 200
    assert (await call(service_token(), service_auth_secret=new)).status_code == 401


async def test_nothing_is_accepted_without_redis():
    response = await call(service_token(), redis_url="redis://127.0.0.1:1/15")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
