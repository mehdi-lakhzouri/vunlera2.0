"""A scan through the real broker and a real worker process. ZAP stays a stub."""

import asyncio

import pytest
import redis.asyncio as redis

from tests.integration.scans.conftest import start_body
from tests.support.environment import TEST_REDIS_URL
from tests.support.processes import running, wait_until
from tests.support.scan_stub import APP, OPTIONS, SECRET, alert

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


async def test_a_killed_worker_leaves_zap_to_the_next_one(data, ready, worker, lab, zap, db):
    lab.polls = None
    process, _ = worker("killed.log")
    scan = await ready(preset="FAST")
    with process as victim:
        await data("POST", f"/{scan}/start", start_body())
        await _wait(data, scan, lambda found: found["step"] == "TRADITIONAL_SPIDER")
        victim.kill()
    # The spider still runs, with the options of the scan.
    assert lab.mode == "protect"
    assert not lab.ended
    await db.execute("UPDATE scans SET heartbeat_at = now() - interval '4 minutes'")
    lost = await data("GET", f"/{scan}")
    assert (lost["status"], lost["error"]) == ("FAILED", "WORKER_LOST")
    # Redis frees ZAP by itself after three minutes. The test does not wait for it.
    async with redis.Redis.from_url(TEST_REDIS_URL) as client:
        await client.delete("vunlera-ai:zap-session")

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
    assert (lab.mode, lab.options) == ("attack", OPTIONS)
    assert list(lab.contexts) == ["Default Context"]
