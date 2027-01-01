"""ZAP is not cleaned while it has results that nobody saved: what happens instead."""

import asyncio
from uuid import UUID

import pytest
from sqlalchemy.exc import OperationalError

from app.integrations.zap.client import ZapClient
from app.integrations.zap.instance import recover
from app.integrations.zap.session import ZapSession
from app.integrations.zap.tables import ZapSettings
from app.modules.findings import collecting, evidence
from app.modules.scans import recovery, runner, saving
from app.workers import tasks
from app.workers.celery_app import TransientTaskError
from tests.integration.scans.conftest import borrowed, reaches, start_body, untouched
from tests.integration.scans.test_evidence import message
from tests.support.login_app import PASSWORD
from tests.support.scan_stub import APP, alert
from tests.support.tokens import bearer, service_token

ALERTS = 6


@pytest.fixture
def full(lab):
    """Each alert is a finding of its own, with its message."""
    lab.alerts = [alert(987, f"{APP}/{n}", messageId=str(n)) for n in range(1, ALERTS + 1)]
    lab.history = {str(n): message(f"{APP}/{n}", f"page {n}") for n in range(1, ALERTS + 1)}
    return lab


@pytest.fixture
def silent_after(monkeypatch):
    """ZAP answers so many questions about its messages, then none."""
    monkeypatch.setattr(collecting, "PATIENCE_SECONDS", 0.1)

    def configure(lab, answers: int) -> None:
        def hang_up() -> None:
            if lab.called.count("core/message") > answers:
                lab.hang_ups["core/message"] = 1

        lab.hooks["core/message"] = hang_up

    return configure


@pytest.fixture
def analysed(monkeypatch):
    """The scans whose findings the agents may read."""
    scans = []

    async def analyse(_, scan_id: UUID) -> None:
        scans.append(str(scan_id))

    monkeypatch.setattr(runner, "analyse_findings", analyse)
    monkeypatch.setattr(saving, "analyse_findings", analyse)
    return scans


async def stored(db) -> list[tuple[str, str]]:
    """Which page each alert has, and it must be its own."""
    rows = await db.fetch(
        "SELECT a.url, e.response_body FROM finding_evidence e"
        " JOIN scan_alerts a ON a.id = e.scan_alert_id ORDER BY a.url"
    )
    return [(row["url"].removeprefix(APP), row["response_body"]) for row in rows]


EVERYTHING = [(f"/{n}", f"page {n}") for n in range(1, ALERTS + 1)]


def answer_again(lab) -> None:
    lab.hooks.clear()
    lab.hang_ups.clear()
    lab.calls.clear()


async def test_a_silent_zap_keeps_what_was_not_read(
    run_scan,
    full,
    silent_after,
    analysed,
    findings,
    app,
    db,
):
    silent_after(full, 2)
    scan = await run_scan()
    # The scan itself succeeded. What ZAP has is neither lost nor erased.
    assert (scan["status"], scan["error"]) == ("COMPLETED", None)
    assert scan["summary"]["warnings"] == ["ZAP_NOT_CLEANED"]
    assert await stored(db) == EVERYTHING[:2]
    assert (await findings())["total"] == ALERTS
    assert full.raised
    assert scan["id"] in await borrowed(db)
    assert analysed == []

    answer_again(full)
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING
    # Only what was missing.
    asked = [call["id"] for name, call in full.calls if name == "core/message"]
    assert asked == ["3", "4", "5", "6"]
    assert await db.fetchval("SELECT count(*) FROM scan_alerts") == ALERTS
    assert (await findings())["total"] == ALERTS
    assert analysed == [scan["id"]]
    assert untouched(full)
    assert await borrowed(db) is None


async def test_a_slow_zap_has_a_time_limit_and_loses_nothing(run_scan, full, app, db, monkeypatch):
    monkeypatch.setattr(collecting, "MAX_SECONDS", 0.5)
    full.delays = {"core/message": 0.2}
    assert (await run_scan())["status"] == "COMPLETED"
    assert 1 <= len(await stored(db)) < ALERTS
    full.delays = {}
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING
    assert untouched(full)


async def test_postgresql_that_fails_during_the_collection(run_scan, full, app, db, monkeypatch):
    monkeypatch.setattr(collecting, "_SAVE_EVERY_SECONDS", 0)
    real, calls = evidence.store, []

    async def store(session, rows):
        calls.append(len(rows))
        if len(calls) == 3:
            raise OperationalError("insert", {}, ConnectionError("gone"))
        return await real(session, rows)

    monkeypatch.setattr(evidence, "store", store)
    scan = await run_scan()
    assert (scan["status"], scan["summary"]["alerts"]["medium"]) == ("COMPLETED", ALERTS)
    assert await stored(db) == EVERYTHING[:2]
    assert full.raised
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING
    assert untouched(full)


async def test_what_changed_in_the_database_is_read_again(run_scan, full, silent_after, app, db):
    """The last check before ZAP forgets: what is stored must be what was written."""
    silent_after(full, 4)
    await run_scan()
    await db.execute(
        "UPDATE finding_evidence SET response_body = 'x' WHERE response_body = 'page 1'"
    )
    answer_again(full)
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING


async def test_the_next_scan_saves_first(run_scan, full, silent_after, app, db):
    silent_after(full, 1)
    first = await run_scan()
    answer_again(full)
    second = await run_scan(preset="FAST")
    assert (second["status"], second["summary"]["warnings"]) == ("COMPLETED", [])
    assert full.called.index("core/message") < full.called.index("core/newSession")
    counts = await db.fetch(
        "SELECT a.scan_id, count(*) AS kept FROM finding_evidence e"
        " JOIN scan_alerts a ON a.id = e.scan_alert_id GROUP BY a.scan_id"
    )
    assert {str(row["scan_id"]): row["kept"] for row in counts} == {
        first["id"]: ALERTS,
        second["id"]: ALERTS,
    }
    assert untouched(full)


async def test_zap_that_restarted_has_nothing_left(
    run_scan, full, silent_after, analysed, app, db, data
):
    """The numbers of its messages start again: they are those of other pages."""
    silent_after(full, 2)
    scan = await run_scan()
    answer_again(full)
    full.contexts = {"Default Context": {}}
    full.history = {str(n): message(f"{APP}/other", "other") for n in range(1, ALERTS + 1)}
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING[:2]
    assert "core/message" not in full.called
    after = await data("GET", f"/{scan['id']}")
    assert after["status"] == "COMPLETED"
    assert after["summary"]["warnings"] == ["ZAP_NOT_CLEANED", "RESULTS_NOT_COLLECTED"]
    assert analysed == [scan["id"]]
    assert await borrowed(db) is None


async def test_zap_does_not_wait_for_ever(run_scan, full, analysed, app, db, data, monkeypatch):
    def fail(*_, **__):
        raise RuntimeError

    monkeypatch.setattr(collecting, "exchange", fail)
    scan = await run_scan()
    resources = app.state.resources
    assert [await recovery.recover_zap(resources) for _ in range(3)] == [False, False, True]
    after = await data("GET", f"/{scan['id']}")
    assert after["summary"]["alerts"]["medium"] == ALERTS
    assert "RESULTS_NOT_COLLECTED" in after["summary"]["warnings"]
    assert analysed == [scan["id"]]
    assert untouched(full)
    assert await borrowed(db) is None


async def test_whoever_cannot_save_does_not_erase(run_scan, full, silent_after, app, db, zap):
    """A test of a profile, and the installation of an add-on."""
    silent_after(full, 2)
    await run_scan()
    answer_again(full)
    resources = app.state.resources
    async with resources.database.sessions() as session:
        row = await session.get(ZapSettings, 1)
    async with ZapClient(zap.url, zap.secret, 5) as client:
        session_of_zap = ZapSession(client, 5)
        assert not await recover(resources, row, session_of_zap)
        assert "core/newSession" not in full.called
        # Nothing is left to protect once ZAP forgot it by itself.
        full.contexts = {"Default Context": {}}
        assert await recover(resources, row, session_of_zap)
    assert await borrowed(db) is None


async def test_a_purged_scan_has_nothing_to_save(run_scan, full, silent_after, app, db, data):
    silent_after(full, 2)
    await run_scan()
    answer_again(full)
    assert await data("DELETE") == {"count": 1}
    assert await recovery.recover_zap(app.state.resources)
    assert await db.fetchval("SELECT count(*) FROM scan_alerts") == 0
    assert untouched(full)
    assert await borrowed(db) is None


async def test_results_of_a_zap_that_did_not_stop_are_not_erased(
    zap, data, ready, queue, app, full, db, monkeypatch
):
    monkeypatch.setattr("app.integrations.zap.instance.STOP_SECONDS", 0.2)
    full.polls, full.ignores_stop = None, True
    full.hooks["spider/status"] = lambda: full.raised or full.raised.extend(full.alerts)
    scan = await ready(preset="FAST")
    await data("POST", f"/{scan}/start", start_body())
    job = asyncio.create_task(runner.run_scan(app.state.resources, queue.pop()))
    await reaches(data, scan, "TRADITIONAL_SPIDER")
    await data("POST", f"/{scan}/cancel")
    assert not await job
    assert (await data("GET", f"/{scan}"))["error"] == "STOP_NOT_CONFIRMED"
    assert not await recovery.recover_zap(app.state.resources)
    assert full.raised

    full.ignores_stop = False
    assert await recovery.recover_zap(app.state.resources)
    assert await stored(db) == EVERYTHING
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["summary"]["alerts"]["medium"]) == ("FAILED", ALERTS)
    assert untouched(full)


# The secrets of an account


async def test_the_password_is_hidden_after_the_scan_too(
    run_scan, full, account, silent_after, app, db
):
    full.history = {
        number: told | {"responseBody": f"Welcome {PASSWORD}"}
        for number, told in full.history.items()
    }
    silent_after(full, 2)
    await run_scan(authProfileId=await account())
    answer_again(full)
    assert await recovery.recover_zap(app.state.resources)
    assert [body for _, body in await stored(db)] == ["Welcome ***"] * ALERTS


async def test_without_its_secrets_nothing_more_is_kept(
    run_scan, full, account, silent_after, app, db, data, client, place
):
    """The password changed: nobody could hide the one of the scan."""
    silent_after(full, 2)
    profile = await account()
    scan = await run_scan(authProfileId=profile)
    answer_again(full)
    response = await client.put(
        f"/api/v1/auth-profiles/{profile}/credentials",
        json={"username": "alice", "password": "another-password", "dedicatedAccount": True},
        params={"targetId": place["targetId"], "scopeRevision": 3},
        headers=bearer(service_token(projectId=place["projectId"])),
    )
    assert response.status_code < 300, response.text
    assert await recovery.recover_zap(app.state.resources)
    assert len(await stored(db)) == 2
    after = await data("GET", f"/{scan['id']}")
    assert "RESULTS_NOT_COLLECTED" in after["summary"]["warnings"]
    assert await borrowed(db) is None


# The worker


@pytest.mark.parametrize(("clean", "asked"), [(True, 0), (False, 1), (None, 1)])
async def test_a_scan_that_left_something_asks_for_a_recovery(monkeypatch, clean, asked):
    sent = []

    async def run_scan(*_):
        if clean is None:
            raise ConnectionError
        return clean

    monkeypatch.setattr(tasks.scans_runner, "run_scan", run_scan)
    monkeypatch.setattr(tasks.recover_zap, "apply_async", lambda **options: sent.append(options))
    job = asyncio.to_thread(tasks.run_scan.run, "00000000-0000-0000-0000-000000000000")
    if clean is None:
        with pytest.raises(ConnectionError):
            await job
    else:
        await job
    assert len(sent) == asked
    # Its worker counts as lost by then.
    assert all(options["countdown"] > 180 for options in sent)


@pytest.mark.parametrize("trouble", [False, ConnectionError()])
async def test_a_recovery_comes_back_until_zap_is_in_order(monkeypatch, trouble):
    async def recover_zap(_):
        if trouble:
            raise trouble
        return False

    monkeypatch.setattr(tasks.recovery, "recover_zap", recover_zap)
    with pytest.raises(TransientTaskError):
        await asyncio.to_thread(tasks.recover_zap.run)
