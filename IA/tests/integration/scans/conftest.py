import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import httpx
import pytest
from fastapi import FastAPI
from pydantic import SecretStr

from app.core.config import Settings
from app.core.credentials import CredentialCipher
from app.integrations.zap import instance
from app.integrations.zap.client import PolicyRule
from app.integrations.zap.passive import SESSION_RULE
from app.integrations.zap.policies.discovery import add_ons_hash, configuration
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles.readiness import fingerprint
from app.modules.auth_profiles.scripts import hash_of
from app.modules.findings import collecting
from app.modules.scans import (
    api_import,
    attack,
    execution_router,
    runner,
    saving,
    signed_in,
    stages,
)
from tests.support.environment import RUNTIME_URL
from tests.support.login_app import PASSWORD, USERNAME
from tests.support.processes import ROOT, run
from tests.support.scan_stub import APP as LAB
from tests.support.scan_stub import OPTIONS, ScanStub
from tests.support.sign_in_stub import APP as SIGN_IN_LAB
from tests.support.sign_in_stub import zest
from tests.support.tokens import bearer, service_token
from tests.support.zap_stub import ZapStub, policy_rule, zap_stub

ACTOR = str(uuid4())
APP = "https://shop.example.com"
ADD_ONS: dict[str, str] = dict.fromkeys(
    (
        *("spider", "client", "spiderAjax", "selenium", "pscan", "pscanrules", "ascanrules"),
        *("network", "oast", "authhelper", "zest", "llm", "openapi", "graphql", "soap"),
    ),
    "1.0.0",
)
SCOPE = {
    "revision": 3,
    "baseUrl": APP,
    "allowedOrigins": [APP],
    "includePaths": ["/"],
    "excludePaths": ["/admin"],
}
LAB_SCOPE = SCOPE | {"baseUrl": LAB, "allowedOrigins": [LAB]}
PASSIVE_RULE, ACTIVE_RULE, OTHER_RULE, SCRIPT_RULE = 10038, 40012, 40018, 50000
SCRIPT = json.dumps(zest()).replace(SIGN_IN_LAB, LAB)

type Api = Callable[..., Awaitable[httpx.Response]]
type Data = Callable[..., Awaitable[dict[str, Any]]]


@pytest.fixture(scope="session", autouse=True)
def _tables(services: None) -> None:
    result = run("alembic", "-c", str(ROOT / "alembic.ini"), "upgrade", "head")
    assert result.returncode == 0, result.stderr


async def clear(connection: asyncpg.Connection) -> None:
    # They hold the alerts of the scans.
    await connection.execute("DELETE FROM findings")
    for table in (
        *("scans", "scan_api_descriptions", "auth_profiles"),
        *("zap_scan_policies", "zap_rules", "zap_settings"),
    ):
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
    for plugin_id, kind in (
        (PASSIVE_RULE, "PASSIVE"),
        (SESSION_RULE, "PASSIVE"),
        (ACTIVE_RULE, "ACTIVE"),
        (OTHER_RULE, "ACTIVE"),
        (SCRIPT_RULE, "ACTIVE"),
    ):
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
def policy(db: asyncpg.Connection, lab: ScanStub) -> Callable[..., Awaitable[str]]:
    """In ZAP and in the catalog. By default its rule 40012 runs, and 50000 does not."""

    async def add(*rules: dict[str, Any], name: str | None = None, strength: str = "MEDIUM") -> str:
        listed = rules or (
            policy_rule(ACTIVE_RULE, attackStrength=strength, alertThreshold="MEDIUM"),
            policy_rule(SCRIPT_RULE, enabled=False),
        )
        name = name or f"Policy {uuid4()}"
        lab.policies[name] = [dict(rule) for rule in listed]
        content, digest = configuration([PolicyRule.model_validate(rule) for rule in listed])
        return str(
            await db.fetchval(
                "INSERT INTO zap_scan_policies (name, source, rules_config, configuration_hash,"
                " zap_version, last_synced_at, created_at, updated_at)"
                " VALUES ($1, 'UNKNOWN', $2, $3, '2.17.1', now(), now(), now()) RETURNING id",
                name,
                json.dumps(content),
                digest,
            )
        )

    return add


@pytest.fixture
def account(
    db: asyncpg.Connection, app: FastAPI, settings: Settings, place: dict[str, str]
) -> Callable[..., Awaitable[str]]:
    """A profile of the laboratory, whose last test ended with this verdict."""

    async def add(
        method: str = "FORM",
        verdict: str | None = "VERIFIED",
        password: str = PASSWORD,
        verification: dict[str, Any] | None = None,
        script: str | None = None,
        **configuration: Any,
    ) -> str:
        login = {} if method in {"HTTP", "MANUAL"} else {"loginUrl": f"{LAB}/login"}
        proof = {
            "proofUrl": f"{LAB}/account",
            "loggedInText": "Signed in as",
            "identityText": USERNAME,
            "logoutUrl": f"{LAB}/logout",
        }
        secret = {
            "username": "" if method == "MANUAL" else USERNAME,
            "password": "" if method == "MANUAL" else password,
            "cookies": {"sid": password} if method == "MANUAL" else {},
        }
        cipher = CredentialCipher(settings.credential_encryption_key)
        profile = await db.fetchval(
            "INSERT INTO auth_profiles (project_id, target_id, name, role, test_identity, method,"
            " configuration, verification, credential_ciphertext, credentials_updated_at,"
            " script_content, script_hash, script_generated_at, script_approved_at)"
            " VALUES ($1, $2, $3, 'customer', 'Alice', $4, $5, $6, $7, now(), $8, $9,"
            " $10, $10) RETURNING id",
            UUID(place["projectId"]),
            UUID(place["targetId"]),
            f"Profile {uuid4()}",
            method,
            json.dumps({"method": method} | login | configuration),
            json.dumps(proof | (verification or {})),
            cipher.encrypt(SecretStr(json.dumps(secret))),
            script,
            hash_of(script) if script else None,
            datetime.now(UTC) if script else None,
        )
        async with app.state.resources.database.sessions() as session:
            current = fingerprint(await session.get(ZapSettings, 1))
        if verdict is not None:
            await db.execute(
                "INSERT INTO auth_profile_tests (profile_id, profile_revision, scope_revision,"
                " allowed_origins, authorized_until, status, verdict, reason, zap_fingerprint,"
                " finished_at) VALUES ($1, 1, 3, '[]', now(), 'SUCCEEDED', $2, $3, $4, now())",
                profile,
                verdict,
                None if verdict == "VERIFIED" else "LOGIN_FAILED",
                current,
            )
        return str(profile)

    return add


# What it found


@pytest.fixture
def findings(client, place):
    async def send(path="", project=place["projectId"], status=200, **sent):
        token = bearer(service_token(projectId=project))
        if path:
            response = await client.get(f"/api/v1/findings{path}", params=sent, headers=token)
        else:
            sent = {"targetIds": [place["targetId"]]} | sent
            response = await client.post("/api/v1/findings/search", json=sent, headers=token)
        assert response.status_code == status, response.text
        return response.json()["data"]

    return send


@pytest.fixture
def proofs(findings):
    """Of the only finding."""

    async def read(**query):
        [finding] = (await findings())["items"]
        return await findings(f"/{finding['id']}/evidence", **query)

    return read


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
    monkeypatch.setattr(api_import, "_POLL_SECONDS", 0.01)
    monkeypatch.setattr(saving, "POLL_SECONDS", 0.01)
    monkeypatch.setattr(collecting, "_WAIT_SECONDS", 0.01)
    monkeypatch.setattr(attack, "_POLICY_SECONDS", 0.01)
    monkeypatch.setattr(attack, "POLL_SECONDS", 0.01)
    monkeypatch.setattr(signed_in, "_WAIT_SECONDS", 0.01)
    monkeypatch.setattr(instance, "_POLL_SECONDS", 0.01)
    monkeypatch.setattr(instance, "_QUIET_SECONDS", 0.01)
    with zap_stub() as running:
        running.scan = lab
        running.policies = lab.policies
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


def untouched(lab: ScanStub) -> bool:
    """ZAP is as it was before the scan."""
    before = ScanStub()
    return (
        lab.mode == before.mode
        and lab.options == OPTIONS
        and lab.rules == before.rules
        and lab.passive_enabled
        and list(lab.contexts) == ["Default Context"]
        and not lab.messages
        and set(lab.scans) == set(lab.ended)
        and all(attack["left"] == 0 for attack in lab.attacks)
        and not any(name.startswith("vunlera-") for name in lab.policies)
        and lab.excluded == before.excluded
        and lab.callbacks == before.callbacks
        and not lab.asks_public_server
        and lab.always_allowed == before.always_allowed
        and not lab.rate_limits
        and not lab.scripts
        and not lab.users
        and set(lab.files.values()) <= {"{}"}
        and not lab.signed_in
    )


async def borrowed(db: asyncpg.Connection) -> str | None:
    return await db.fetchval("SELECT borrowed FROM zap_settings")


async def reaches(data: Data, scan: str, step: str) -> None:
    async with asyncio.timeout(20):
        while (await data("GET", f"/{scan}"))["step"] != step:  # noqa: ASYNC110
            await asyncio.sleep(0.02)


def start_body(hours: float = 1, **changes: Any) -> dict[str, Any]:
    until = datetime.now(UTC) + timedelta(hours=hours)
    return {"scope": LAB_SCOPE, "authorizedUntil": until.isoformat()} | changes


def scan_body(**changes: Any) -> dict[str, Any]:
    return {"id": str(uuid4()), "name": "Weekly", "type": "BASELINE"} | changes
