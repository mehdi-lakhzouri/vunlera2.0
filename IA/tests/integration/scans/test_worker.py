"""A scan through the real broker and a real worker process. ZAP stays a stub."""

import asyncio

import pytest
import redis.asyncio as redis
from billiard.exceptions import WorkerLostError
from celery import signals

from app.modules.scans import recovery
from app.workers import tasks
from tests.integration.scans.conftest import SCRIPT, borrowed, start_body, untouched
from tests.integration.scans.test_evidence import message
from tests.support.environment import TEST_REDIS_URL
from tests.support.processes import running, wait_until
from tests.support.scan_stub import APP, SECRET, alert

WORKER = ("celery", "-A", "app.workers.celery_app", "worker")


@pytest.fixture
def worker(tmp_path):
    env = {"LOG_FORMAT": "json", "LOG_LEVEL": "DEBUG"}

    def start(name):
        return running(tmp_path / name, *WORKER, **env), tmp_path / name

    return start


async def _wait(data, scan, done):
    async with asyncio.timeout(60):
        while not done(found := await data("GET", f"/{scan}")):  # noqa: ASYNC110
            await asyncio.sleep(0.2)
    return found


async def test_a_worker_runs_the_scan_and_logs_no_secret(data, ready, worker, lab, zap):
    lab.pages.append(f"{APP}/a?token={SECRET}")
    lab.alerts = [alert(evidence=SECRET)]
    process, log = worker("worker.log")
    scan = await ready()
    with process:
        await data("POST", f"/{scan}/start", start_body())
        ended = await _wait(data, scan, lambda found: found["finishedAt"])
        await asyncio.to_thread(
            wait_until, lambda: "scan.finished" in log.read_text("utf-8"), "the log"
        )
    assert (ended["status"], ended["summary"]["resources"]) == ("COMPLETED", 6)
    content = log.read_text("utf-8")
    assert SECRET not in content
    assert zap.key not in content


async def _kill_during(data, ready, worker, lab, step, **choices) -> str:
    """Returns a lost scan: ZAP still works for it, with its settings."""
    process, _ = worker("killed.log")
    scan = await ready(**choices)
    with process as victim:
        await data("POST", f"/{scan}/start", start_body())
        await _wait(
            data, scan, lambda found: (found["step"], bool(found["progress"])) == (step, True)
        )
        victim.kill()
    assert lab.mode == "protect"
    return scan


async def _forget_the_lease(db) -> None:
    await db.execute("UPDATE scans SET heartbeat_at = now() - interval '4 minutes'")
    # Redis frees ZAP by itself after three minutes. The test does not wait for it.
    async with redis.Redis.from_url(TEST_REDIS_URL) as client:
        await client.delete("vunlera-ai:zap-session")


async def test_a_killed_worker_leaves_zap_to_the_next_one(data, ready, worker, lab, zap, db):
    lab.polls = None
    scan = await _kill_during(data, ready, worker, lab, "TRADITIONAL_SPIDER", preset="FAST")
    assert not lab.ended
    await _forget_the_lease(db)
    lost = await data("GET", f"/{scan}")
    assert (lost["status"], lost["error"]) == ("FAILED", "WORKER_LOST")

    lab.polls = 1
    process, _ = worker("next.log")
    second = await ready(preset="FAST")
    with process:
        await data("POST", f"/{second}/start", start_body())
        ended = await _wait(data, second, lambda found: found["finishedAt"])
    assert ended["status"] == "COMPLETED"
    # The lost scan never started again, and ZAP has its own options back.
    assert (await data("GET", f"/{scan}"))["status"] == "FAILED"
    assert lab.called.count("spider/scan") == 2
    assert "0" in lab.ended
    assert untouched(lab)


async def test_a_restarted_worker_stops_an_abandoned_attack(
    data, ready, worker, lab, zap, db, policy, account
):
    """Nobody starts another scan: ZAP must not go on attacking for a dead one."""
    lab.attack_polls = None
    choices = {
        "type": "ACTIVE",
        "preset": "CUSTOM",
        "customization": {"activeScan": {"attackStrength": "LOW", "requestsPerSecond": 9}},
        "policyId": await policy(),
        "authProfileId": await account("AI_ASSISTED", script=SCRIPT),
    }
    scan = await _kill_during(data, ready, worker, lab, "ACTIVE_SCAN", **choices)
    assert lab.attacks[0]["left"] is None
    assert lab.scripts
    assert lab.rate_limits
    await _forget_the_lease(db)

    process, log = worker("restarted.log")
    with process:
        await asyncio.to_thread(
            wait_until, lambda: "zap.recovered" in log.read_text("utf-8"), "the recovery"
        )
    assert await borrowed(db) is None
    # A worker that died cannot sign out of the application.
    lab.signed_in = False
    assert untouched(lab)
    row = await db.fetchrow("SELECT status::text, error::text FROM scans")
    assert tuple(row) == ("FAILED", "WORKER_LOST")
    assert (await data("GET", f"/{scan}"))["finishedAt"]


async def test_a_worker_killed_while_it_reads_the_exchanges(
    data, ready, worker, lab, zap, db, findings
):
    """Another worker reads the rest: nothing is lost, and nothing is there twice."""
    pages = range(1, 41)
    lab.alerts = [alert(987, f"{APP}/{n}", messageId=str(n)) for n in pages]
    lab.history = {str(n): message(f"{APP}/{n}", f"page {n}") for n in pages}
    lab.delays = {"core/message": 0.3}
    count = "SELECT count(*) FROM finding_evidence"
    process, _ = worker("killed.log")
    scan = await ready(preset="FAST")
    with process as victim:
        await data("POST", f"/{scan}/start", start_body())
        async with asyncio.timeout(60):
            while not await db.fetchval(count):  # noqa: ASYNC110
                await asyncio.sleep(0.1)
        victim.kill()
    before = await db.fetchval(count)
    assert before < len(pages)
    assert lab.raised
    await _forget_the_lease(db)
    lab.delays = {}
    lab.calls.clear()

    process, log = worker("restarted.log")
    with process:
        await asyncio.to_thread(
            wait_until, lambda: "zap.recovered" in log.read_text("utf-8"), "the recovery"
        )
    assert lab.called.count("core/message") == len(pages) - before
    rows = await db.fetch(
        "SELECT a.url, e.response_body FROM finding_evidence e"
        " JOIN scan_alerts a ON a.id = e.scan_alert_id"
    )
    assert {(row["url"], row["response_body"]) for row in rows} == {
        (f"{APP}/{n}", f"page {n}") for n in pages
    }
    assert await db.fetchval("SELECT count(*) FROM scan_alerts") == len(pages)
    ended = await data("GET", f"/{scan}")
    assert (ended["status"], ended["error"]) == ("FAILED", "WORKER_LOST")
    assert ended["summary"]["alerts"]["medium"] == len(pages)
    assert (await findings())["total"] == len(pages)
    assert await borrowed(db) is None
    assert untouched(lab)


async def test_the_recovery_leaves_a_living_scan_alone(app, client, zap, lab, db, monkeypatch):
    monkeypatch.setattr(recovery, "_PATIENCE_SECONDS", 0.2)
    await db.execute("UPDATE zap_settings SET borrowed = '{}'")
    resources = app.state.resources
    async with resources.redis.lock("vunlera-ai:zap-session", timeout=30):
        await recovery.recover_zap(resources)
    assert lab.calls == []


async def test_nothing_to_recover_asks_nothing(app, client, zap, lab):
    await recovery.recover_zap(app.state.resources)
    assert lab.calls == []


@pytest.mark.parametrize(
    ("error", "expected"), [(WorkerLostError("signal 9"), 1), (ValueError("no"), 0)]
)
def test_a_killed_process_asks_for_a_recovery(monkeypatch, error, expected):
    """In production, the process of a scan dies and its worker goes on."""
    sent = []
    monkeypatch.setattr(tasks.recover_zap, "apply_async", lambda **options: sent.append(options))
    signals.task_failure.send(
        sender=tasks.run_scan, task_id="1", exception=error, args=(), kwargs={}, einfo=None
    )
    assert len(sent) == expected
