import json
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.integrations.zap import instance
from app.integrations.zap.policies.discovery import add_ons_hash
from app.modules.scans import execution_router, runner, stages
from tests.support.environment import RUNTIME_URL
from tests.support.processes import ROOT, run
from tests.support.scan_stub import APP as LAB
from tests.support.scan_stub import ScanStub
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZapStub, zap_stub

ACTOR = str(uuid4())
APP = "https://shop.example.com"
ADD_ONS: dict[str, str] = dict.fromkeys(
    ("spider", "client", "spiderAjax", "selenium", "pscan", "pscanrules", "ascanrules"), "1.0.0"
)
SCOPE = {
    "revision": 3,
    "baseUrl": APP,
    "allowedOrigins": [APP],
    "includePaths": ["/"],
    "excludePaths": ["/admin"],
}
LAB_SCOPE = SCOPE | {"baseUrl": LAB, "allowedOrigins": [LAB]}
PASSIVE_RULE, ACTIVE_RULE = 10038, 40012
# Nothing may show it.
CIPHERTEXT = "encrypted-credentials"

type Api = Callable[..., Awaitable[httpx.Response]]
type Data = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture(scope="session", autouse=True)
def _tables(services: None) -> None:
    result = run("alembic", "-c", str(ROOT / "alembic.ini"), "upgrade", "head")
    assert result.returncode == 0, result.stderr


async def clear(connection: asyncpg.Connection) -> None:
    for table in ("scans", "auth_profiles", "zap_scan_policies", "zap_rules", "zap_settings"):
        await connection.execute(f"DELETE FROM {table}")


@pytest.fixture
async def db() -> AsyncIterator[asyncpg.Connection]:
    """ZAP was checked and its catalogs were read. Nothing listens at its address."""
    connection = await asyncpg.connect(RUNTIME_URL, server_settings={"search_path": "ai"})
    await clear(connection)
    await connection.execute(
        "INSERT INTO zap_settings (base_url, credential_ciphertext, timeout_seconds, last_status,"
        " last_checked_at, version, add_ons, inventory_at, policies_sync_attempted_at,"
        " policies_synced_at, policies_zap_version, policies_add_ons_hash)"
        " VALUES ('http://127.0.0.1:1', 'x', 5, 'CONNECTED', now(), '2.17.1', $1, now(), now(),"
        " now(), '2.17.1', $2)",
        json.dumps(
            [
                {"id": name, "name": name, "version": version, "status": "release"}
                for name, version in ADD_ONS.items()
            ]
        ),
        add_ons_hash(ADD_ONS),
    )
    for plugin_id, kind in ((PASSIVE_RULE, "PASSIVE"), (ACTIVE_RULE, "ACTIVE")):
        await connection.execute(
            "INSERT INTO zap_rules (plugin_id, alert_ref, rule_type, plugin_name, name,"
            " zap_version, last_synced_at, created_at, updated_at)"
            " VALUES ($1, $2, $3, 'Rule', 'Rule', '2.17.1', now(), now(), now())",
            plugin_id,
            str(plugin_id),
            kind,
        )
    yield connection
    # Other suites empty the tables that the scans refer to.
    await clear(connection)
    await connection.close()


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
        project: str | None = place["projectId"],
        target: str | None = place["targetId"],
        **query: Any,
    ) -> httpx.Response:
        return await client.request(
            method,
            f"/api/v1/scans{path}",
            json=body,
            params={k: v for k, v in ({"targetId": target} | query).items() if v is not None},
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


@pytest.fixture
def policy(db: asyncpg.Connection) -> Callable[..., Awaitable[str]]:
    async def add(strength: str = "MEDIUM", plugin_id: int = ACTIVE_RULE) -> str:
        rule = {
            "plugin_id": plugin_id,
            "enabled": True,
            "attack_strength": strength,
            "alert_threshold": "MEDIUM",
            "dependencies": [],
            "dependencies_available": True,
        }
        return str(
            await db.fetchval(
                "INSERT INTO zap_scan_policies (name, source, rules_config, configuration_hash,"
                " zap_version, last_synced_at, created_at, updated_at)"
                " VALUES ($1, 'UNKNOWN', $2, $3, '2.17.1', now(), now(), now()) RETURNING id",
                f"Policy {uuid4()}",
                json.dumps([rule]),
                "a" * 64,
            )
        )

    return add


@pytest.fixture
def profile(db: asyncpg.Connection, place: dict[str, str]) -> Callable[..., Awaitable[str]]:
    async def add(target: str = place["targetId"], *, credentials: bool = True) -> str:
        return str(
            await db.fetchval(
                "INSERT INTO auth_profiles (project_id, target_id, name, role, test_identity,"
                " method, configuration, verification, credential_ciphertext,"
                " credentials_updated_at) VALUES ($1, $2, $3, 'customer', 'Alice', 'HTTP',"
                " '{\"method\": \"HTTP\"}', '{}', $4, CASE WHEN $4::text IS NULL THEN NULL"
                " ELSE now() END) RETURNING id",
                UUID(place["projectId"]),
                UUID(target),
                f"Profile {uuid4()}",
                CIPHERTEXT if credentials else None,
            )
        )

    return add


# A scan that runs


@pytest.fixture
def lab() -> ScanStub:
    return ScanStub()


@pytest.fixture
async def zap(
    db: asyncpg.Connection, settings: Settings, lab: ScanStub, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[ZapStub]:
    """ZAP answers, and the scans do not wait between two questions."""
    monkeypatch.setattr(stages, "POLL_SECONDS", 0.01)
    monkeypatch.setattr(instance, "_POLL_SECONDS", 0.01)
    monkeypatch.setattr(instance, "_QUIET_SECONDS", 0.01)
    with zap_stub() as running:
        running.scan = lab
        cipher = CredentialCipher(settings.credential_encryption_key)
        await db.execute(
            "UPDATE zap_settings SET base_url = $1, credential_ciphertext = $2",
            running.url,
            cipher.encrypt(running.secret),
        )
        yield running


@pytest.fixture
def queue(monkeypatch: pytest.MonkeyPatch) -> list[UUID]:
    """What would go to the worker."""
    queued: list[UUID] = []
    monkeypatch.setattr(execution_router, "_enqueue", queued.append)
    return queued


@pytest.fixture
def ready(data: Data) -> Callable[..., Awaitable[str]]:
    async def add(**choices: Any) -> str:
        options = {name: choices.pop(name) for name in ("project", "target") if name in choices}
        scan = await data("POST", "", scan_body(**choices), **options)
        await data("POST", f"/{scan['id']}/validate", {"scope": LAB_SCOPE}, **options)
        return scan["id"]

    return add


@pytest.fixture
def run_scan(
    zap: ZapStub, data: Data, queue: list[UUID], ready: Callable[..., Awaitable[str]], app: FastAPI
) -> Data:
    """Starts a scan, runs it as the worker would, and returns how it ended."""

    async def execute(**choices: Any) -> dict[str, Any]:
        scan = await ready(**choices)
        started = await data("POST", f"/{scan}/start", start_body())
        assert started["status"] == "QUEUED"
        await runner.run_scan(app.state.resources, queue.pop())
        return await data("GET", f"/{scan}")

    return execute


def start_body(hours: float = 1, **changes: Any) -> dict[str, Any]:
    until = datetime.now(UTC) + timedelta(hours=hours)
    return {"scope": LAB_SCOPE, "authorizedUntil": until.isoformat()} | changes


def scan_body(**changes: Any) -> dict[str, Any]:
    return {"id": str(uuid4()), "name": "Weekly", "type": "BASELINE"} | changes
