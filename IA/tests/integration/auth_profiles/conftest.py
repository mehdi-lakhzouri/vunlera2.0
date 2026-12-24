import json
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Settings, load_settings
from app.core.credentials import CredentialCipher
from app.modules.auth_profiles import router
from app.modules.auth_profiles.runner import run_test
from tests.support.certificate import write_certificate
from tests.support.environment import RUNTIME_URL
from tests.support.login_app import PASSWORD, PROOF, USERNAME
from tests.support.processes import ROOT, run
from tests.support.sign_in_stub import APP, SignInStub
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZapStub, add_on, zap_stub

ACTOR = str(uuid4())
ADD_ONS = ("authhelper", "selenium", "zest", "llm")

type Api = Callable[..., Awaitable[httpx.Response]]
type Data = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture(scope="session", autouse=True)
def _tables(services: None) -> None:
    result = run("alembic", "-c", str(ROOT / "alembic.ini"), "upgrade", "head")
    assert result.returncode == 0, result.stderr


@pytest.fixture(scope="session")
def certificate(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    return write_certificate(tmp_path_factory.mktemp("tls"))


@pytest.fixture
def zap(certificate: tuple[Path, Path]) -> Iterator[ZapStub]:
    with zap_stub(certificate) as running:
        running.sign_in = SignInStub()
        yield running


@pytest.fixture
def lab(zap: ZapStub) -> SignInStub:
    """The application, and what the stub of ZAP does with it."""
    assert zap.sign_in
    return zap.sign_in


@pytest.fixture
def settings(zap: ZapStub, certificate: tuple[Path, Path]) -> Settings:
    return load_settings(
        zap_allowed_origins=zap.url,
        zap_ca_file=certificate[0],
        zap_egress_restricted=True,
        auth_test_allowed_origins=APP,
        zap_script_transfer_enabled=True,
    )


@pytest.fixture
async def db(settings: Settings, zap: ZapStub) -> AsyncIterator[asyncpg.Connection]:
    """ZAP is configured, and its last check succeeded."""
    connection = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
    await connection.execute("DELETE FROM zap_settings")
    await connection.execute("DELETE FROM auth_profiles")
    await connection.execute(
        "INSERT INTO zap_settings (base_url, credential_ciphertext, timeout_seconds, last_status,"
        " last_checked_at, version, add_ons, inventory_at)"
        " VALUES ($1, $2, 5, 'CONNECTED', now(), '2.17.1', $3, now())",
        zap.url,
        CredentialCipher(settings.credential_encryption_key).encrypt(zap.secret),
        json.dumps([add_on(name) for name in ADD_ONS]),
    )
    yield connection
    await connection.close()


@pytest.fixture
def queue(monkeypatch: pytest.MonkeyPatch) -> list[UUID]:
    """What would go to the worker."""
    queued: list[UUID] = []
    monkeypatch.setattr(router, "_enqueue", queued.append)
    return queued


@pytest.fixture
def place() -> dict[str, str]:
    return {"projectId": str(uuid4()), "targetId": str(uuid4())}


@pytest.fixture
def api(db: asyncpg.Connection, client: httpx.AsyncClient, place: dict[str, str]) -> Api:
    """backend-next, acting for a user on one target."""

    async def send(
        method: str,
        path: str = "",
        body: Any = None,
        /,
        project: str = place["projectId"],
        target: str = place["targetId"],
        scope: int = 1,
        **query: Any,
    ) -> httpx.Response:
        params = {"targetId": target, "scopeRevision": scope} | query
        return await client.request(
            method,
            f"/api/v1/auth-profiles{path}",
            json=body,
            params={k: v for k, v in params.items() if v is not None},
            headers=bearer(service_token(actorId=ACTOR, projectId=project)),
        )

    return send


@pytest.fixture
def data(api: Api) -> Data:
    async def send(
        method: str, path: str = "", body: Any = None, /, **options: Any
    ) -> dict[str, Any]:
        response = await api(method, path, body, **options)
        assert response.status_code < 300, response.text
        return response.json()["data"]

    return send


def profile_body(method: str = "BROWSER", **changes: Any) -> dict[str, Any]:
    login = {} if method in {"HTTP", "MANUAL"} else {"loginUrl": f"{APP}/login"}
    account = {"username": USERNAME, "password": PASSWORD, "dedicatedAccount": True}
    return {
        "id": str(uuid4()),
        "name": f"{method} profile",
        "role": "customer",
        "testIdentity": "Alice, test account",
        "configuration": {"method": method} | login,
        "verification": {"proofUrl": f"{APP}/account", "loggedInText": PROOF},
        "credentials": account,
    } | changes


@pytest.fixture
def test_profile(data: Data, queue: list[UUID], app: FastAPI) -> Data:
    """Queues a test, runs it as the worker would, and returns its result."""

    async def execute(profile_id: str, **options: Any) -> dict[str, Any]:
        body = {"allowedOrigins": [APP]}
        test = await data("POST", f"/{profile_id}/tests", body, **options)
        await run_test(app.state.resources, queue.pop())
        return await data("GET", f"/{profile_id}/tests/{test['id']}", **options)

    return execute
