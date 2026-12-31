import asyncio
import json

import pytest

from app.integrations.zap import add_ons, router
from app.integrations.zap.capabilities import MANAGED
from app.workers import tasks
from tests.support.scan_stub import ScanStub
from tests.support.zap_stub import ESSENTIAL, active_rule, add_on, policy_rule

NEW_RULE = 40046


class _Installer(ScanStub):
    """A ZAP that installs what its marketplace has."""

    def __init__(self, zap):
        super().__init__()
        self.zap = zap
        self.installed = []
        # Accepted, and then not there.
        self.broken = set()

    def _autoupdate_installAddon(self, id):  # noqa: A002, N802
        self.installed.append(id)
        if id not in self.broken:
            (new,) = [found for found in self.zap.marketplace if found["id"] == id]
            self.zap.add_ons = [found for found in self.zap.add_ons if found["id"] != id] + [new]
            if id == "ascanrulesBeta":
                self.zap.active_rules.append(
                    active_rule(NEW_RULE, "Server Side Request Forgery") | {"status": "beta"}
                )
                self.zap.policies["Default Policy"].append(policy_rule(NEW_RULE))
        return {"Result": "OK"}


@pytest.fixture(autouse=True)
async def _empty(db):
    await db.execute("DELETE FROM zap_rules")
    await db.execute("DELETE FROM zap_scan_policies")


@pytest.fixture
def lab(zap):
    zap.marketplace = [
        add_on("spider"),
        add_on("openapi") | {"version": "2.0.0"},
        add_on("oast"),
        add_on("ascanrulesBeta") | {"status": "beta"},
        # Not one of ours.
        add_on("jython"),
        add_on("network") | {"version": "9.0.0"},
    ]
    zap.scan = _Installer(zap)
    return zap.scan


@pytest.fixture
def queue(monkeypatch):
    sent = []
    monkeypatch.setattr(router, "_enqueue", lambda change_id: sent.append(str(change_id)))
    return sent


@pytest.fixture
def ask(call, queue):
    async def send(*names, status=202):
        response = await call("POST", "add-ons/install", {"addOns": list(names)})
        assert response.status_code == status, response.text
        return response.json().get("data") or response.json()["error"]

    return send


@pytest.fixture
def work(queue):
    async def run():
        await asyncio.to_thread(tasks.install_zap_add_ons.run, queue[-1])

    return run


def managed(found, name):
    (item,) = [item for item in found["managed"] if item["id"] == name]
    return item


async def test_what_zap_offers_among_our_add_ons(configure, data, lab):
    await configure()
    await data("POST", "check")
    found = await data("GET", "add-ons")
    assert found["updatesKnown"] is True
    assert found["change"] is None
    assert managed(found, "openapi") == {
        "id": "openapi",
        "name": "Openapi",
        "status": "release",
        "installedVersion": "1.0.0",
        "availableVersion": "2.0.0",
        "capabilities": ["OPENAPI_IMPORT"],
        "experimentalRules": False,
    }
    # Up to date, missing, and missing without an offer.
    assert managed(found, "spider")["availableVersion"] is None
    beta = managed(found, "ascanrulesBeta")
    assert (beta["installedVersion"], beta["availableVersion"]) == (None, "1.0.0")
    assert (beta["status"], beta["experimentalRules"]) == ("beta", True)
    assert managed(found, "client")["installedVersion"] is None
    assert not {"jython", "network"} & {item["id"] for item in found["managed"]}


async def test_without_the_internet_nothing_is_offered(configure, data, zap, ask):
    await configure()
    assert (await data("POST", "check"))["status"] == "CONNECTED"
    found = await data("GET", "add-ons")
    assert found["updatesKnown"] is False
    assert {item["availableVersion"] for item in found["managed"]} == {None}
    assert "offers nothing for oast" in str(await ask("oast", status=400))


async def test_installs_updates_and_reads_the_catalogs_again(
    configure, data, docs, lab, ask, work, db
):
    await configure()
    await data("POST", "check")
    started = await ask("openapi", "ascanrulesBeta")
    assert started["change"]["status"] == "RUNNING"
    assert started["change"]["addOns"] == ["ascanrulesBeta", "openapi"]
    await work()

    found = await data("GET", "add-ons")
    assert (found["change"]["status"], found["change"]["message"]) == ("SUCCEEDED", None)
    assert managed(found, "openapi")["installedVersion"] == "2.0.0"
    assert managed(found, "openapi")["availableVersion"] is None
    assert managed(found, "ascanrulesBeta")["installedVersion"] == "1.0.0"
    rule = await db.fetchrow("SELECT maturity FROM zap_rules WHERE plugin_id = $1", NEW_RULE)
    assert rule["maturity"] == "beta"
    assert (await data("GET", "policies"))["total"] == 3

    # Delivered twice.
    await work()
    assert sorted(lab.installed) == ["ascanrulesBeta", "openapi"]


@pytest.mark.parametrize("name", ["jython", "network", "spider", "../evil"])
async def test_only_what_was_offered_among_ours(configure, data, lab, ask, queue, name):
    await configure()
    await data("POST", "check")
    assert name in str(await ask(name, status=400))
    assert queue == []


async def test_never_during_a_scan(configure, data, lab, ask, work, app):
    await configure()
    await data("POST", "check")
    resources = app.state.resources
    lock = resources.redis.lock(f"{resources.settings.redis_key_prefix}zap-session", timeout=60)
    assert await lock.acquire(blocking=False)
    try:
        assert "scan or a test" in str(await ask("oast", status=409))
    finally:
        await lock.release()
    # It started between the request and the worker.
    await ask("oast")
    assert await lock.acquire(blocking=False)
    try:
        await work()
    finally:
        await lock.release()
    change = (await data("GET", "add-ons"))["change"]
    assert change["status"] == "FAILED"
    assert "scan or a test" in change["message"]
    assert lab.installed == []


async def test_one_installation_at_a_time(configure, data, lab, ask, db):
    await configure()
    await data("POST", "check")
    await ask("oast")
    assert "already" in str(await ask("openapi", status=409))

    # Its worker disappeared.
    stored = json.loads(await db.fetchval("SELECT add_ons_change FROM zap_settings"))
    stored["started_at"] = "2026-01-01T00:00:00Z"
    await db.execute("UPDATE zap_settings SET add_ons_change = $1", json.dumps(stored))
    assert (await data("GET", "add-ons"))["change"]["status"] == "FAILED"
    await ask("openapi")


async def test_what_zap_did_not_install_is_said(configure, data, docs, lab, ask, work):
    await configure()
    await data("POST", "check")
    lab.broken.add("openapi")
    await ask("openapi", "oast")
    await work()
    found = await data("GET", "add-ons")
    assert found["change"]["status"] == "FAILED"
    assert found["change"]["message"] == "ZAP did not install openapi."
    assert managed(found, "oast")["installedVersion"] == "1.0.0"


async def test_an_add_on_that_restarts_the_api(configure, data, docs, lab, ask, work):
    """ZAP hangs up on the call that installs it, and answers again right after."""
    await configure()
    await data("POST", "check")
    lab.hooks["autoupdate/installAddon"] = lambda: lab._autoupdate_installAddon("oast")
    lab.hang_ups["autoupdate/installAddon"] = 1
    await ask("oast")
    await work()
    assert (await data("GET", "add-ons"))["change"]["status"] == "SUCCEEDED"


async def test_the_work_of_somebody_else_is_kept(configure, data, lab, ask, work):
    await configure()
    await data("POST", "check")
    lab.contexts["Somebody"] = "7"
    await ask("oast")
    await work()
    assert "Somebody else" in (await data("GET", "add-ons"))["change"]["message"]
    assert lab.installed == []


async def test_not_queued(configure, data, lab, ask, monkeypatch):
    def down(_):
        raise ConnectionError

    await configure()
    await data("POST", "check")
    monkeypatch.setattr(router, "_enqueue", down)
    await ask("oast", status=503)
    assert (await data("GET", "add-ons"))["change"]["status"] == "FAILED"


def test_the_worker_knows_the_task():
    assert "zap.install_add_ons" in tasks.celery_app.tasks
    assert add_ons.LOST_AFTER_SECONDS > add_ons.LONGEST_SECONDS
    assert set(ESSENTIAL) <= set(MANAGED)
