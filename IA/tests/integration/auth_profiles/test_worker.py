"""The same sequence through the real broker and a real worker process."""

import asyncio

import pytest
import redis.asyncio as redis

from tests.integration.auth_profiles.conftest import profile_body
from tests.support.environment import TEST_REDIS_URL
from tests.support.login_app import PASSWORD
from tests.support.processes import running, wait_until
from tests.support.sign_in_stub import APP

WORKER = ("celery", "-A", "app.workers.celery_app", "worker")
START = {"allowedOrigins": [APP]}


@pytest.fixture
def worker(settings, tmp_path):
    env = {
        "LOG_FORMAT": "json",
        "LOG_LEVEL": "INFO",
        "ZAP_ALLOWED_ORIGINS": ",".join(settings.zap_allowed_origins),
        "ZAP_CA_FILE": str(settings.zap_ca_file),
        "ZAP_EGRESS_RESTRICTED": "true",
        "AUTH_TEST_ALLOWED_ORIGINS": APP,
        "ZAP_SCRIPT_TRANSFER_ENABLED": "true",
    }

    def start(name):
        return running(tmp_path / name, *WORKER, **env), tmp_path / name

    return start


async def _wait(data, path, done):
    async with asyncio.timeout(30):
        while not done(test := await data("GET", path)):  # noqa: ASYNC110
            await asyncio.sleep(0.2)
    return test


async def test_a_worker_runs_the_test_and_logs_no_secret(db, data, worker):
    profile = (await data("POST", "", profile_body()))["id"]
    process, log = worker("worker.log")
    with process:
        test = await data("POST", f"/{profile}/tests", START)
        path = f"/{profile}/tests/{test['id']}"
        ended = await _wait(data, path, lambda found: found["finishedAt"])
        assert (ended["status"], ended["verdict"]) == ("SUCCEEDED", "VERIFIED")
        await asyncio.to_thread(
            wait_until, lambda: "auth_test.finished" in log.read_text("utf-8"), "the log"
        )
    assert PASSWORD not in log.read_text("utf-8")


async def test_a_killed_worker_leaves_a_profile_that_can_be_tested_again(db, data, worker, lab):
    profile = (await data("POST", "", profile_body()))["id"]
    lab.delays["users/authenticateAsUser"] = 5
    process, _ = worker("killed.log")
    with process as victim:
        test = await data("POST", f"/{profile}/tests", START)
        path = f"/{profile}/tests/{test['id']}"
        await _wait(data, path, lambda found: found["step"] == "SIGNING_IN")
        await asyncio.sleep(0.5)
        victim.kill()
    lab.delays.clear()
    # ZAP finishes what it started. With that session, the next test could not conclude.
    await asyncio.to_thread(wait_until, lambda: lab.sessions, "the end of the sign-in")
    lab.sessions.clear()
    assert len(lab.contexts) == 2
    await db.execute(
        "UPDATE auth_profile_tests SET started_at = now() - interval '10 minutes',"
        " created_at = now() - interval '10 minutes'"
    )
    assert (await data("GET", path))["reason"] == "WORKER_LOST"
    # Redis frees ZAP by itself after a few minutes. The test does not wait for it.
    await _free_zap()

    process, _ = worker("next.log")
    with process:
        again = await data("POST", f"/{profile}/tests", START)
        ended = await _wait(
            data, f"/{profile}/tests/{again['id']}", lambda found: found["finishedAt"]
        )
    assert (ended["status"], ended["verdict"]) == ("SUCCEEDED", "VERIFIED")
    assert list(lab.contexts) == ["Default Context"]


async def _free_zap():
    async with redis.Redis.from_url(TEST_REDIS_URL) as client:
        assert await client.pttl("vunlera-ai:zap-session") > 0
        await client.delete("vunlera-ai:zap-session")
