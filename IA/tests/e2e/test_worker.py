"""A real worker process, reached through the real broker."""

import json
import sys

import pytest
import redis

from app.core.context import RequestContext, set_context
from app.workers.celery_app import celery_app
from app.workers.tasks import ping
from tests.support.environment import TEST_REDIS_URL
from tests.support.processes import running, wait_until

WAIT = 30
WORKER = ("celery", "-A", "app.workers.celery_app", "worker", "-I", "tests.support.worker_tasks")


@pytest.fixture(scope="module")
def worker_log(tmp_path_factory):
    log = tmp_path_factory.mktemp("worker") / "worker.log"
    env = {
        "LOG_FORMAT": "json",
        "LOG_LEVEL": "INFO",
        "WORKER_RETRY_BACKOFF_SECONDS": "1",
        "WORKER_RETRY_BACKOFF_MAX_SECONDS": "1",
        "WORKER_MAX_RETRIES": "2",
        "WORKER_SOFT_TIME_LIMIT_SECONDS": "2",
        "WORKER_TIME_LIMIT_SECONDS": "4",
    }
    with running(log, *WORKER, **env) as process:
        wait_until(
            lambda: process.poll() is not None or " ready." in log.read_text("utf-8"), "the worker"
        )
        assert process.poll() is None, log.read_text("utf-8")
        yield log


def test_the_output_is_json_only(worker_log):
    for line in worker_log.read_text("utf-8").splitlines():
        json.loads(line)


def events(log, task_id: str) -> list[dict]:
    def read() -> list[dict]:
        # The last line may still be incomplete.
        lines = [line for line in log.read_text("utf-8").splitlines() if line.endswith("}")]
        return [line for line in map(json.loads, lines) if line.get("taskId") == task_id]

    wait_until(lambda: any(line["eventType"] == "task.ended" for line in read()), "the last event")
    return read()


def test_a_task_runs_and_keeps_the_correlation_id(worker_log):
    set_context(RequestContext("request-0001", "correlation-0001"))
    result = ping.delay()
    assert result.get(timeout=WAIT) == {"status": "ok", "correlationId": "correlation-0001"}
    lines = events(worker_log, result.id)
    assert [line["eventType"] for line in lines] == ["task.started", "task.ended"]
    assert {line["requestId"] for line in lines} == {"request-0001"}
    assert lines[0]["taskName"] == "system.ping"


def test_a_transient_failure_is_retried_with_the_same_context(worker_log):
    set_context(RequestContext("request-0002", "correlation-0002"))
    result = celery_app.send_task("tests.flaky", [2])
    assert result.get(timeout=WAIT) == 3
    lines = events(worker_log, result.id)
    assert [line["attempt"] for line in lines if line["eventType"] == "task.started"] == [1, 2, 3]
    assert {line["correlationId"] for line in lines} == {"correlation-0002"}
    assert "hunter2" not in worker_log.read_text("utf-8")


def test_retries_are_bounded(worker_log):
    result = celery_app.send_task("tests.flaky", [99])
    with pytest.raises(Exception, match="refused"):
        result.get(timeout=WAIT)


def test_any_other_failure_is_final(worker_log):
    result = celery_app.send_task("tests.broken")
    with pytest.raises(ValueError, match="final failure"):
        result.get(timeout=WAIT)
    kinds = [line["eventType"] for line in events(worker_log, result.id)]
    assert kinds == ["task.started", "task.failed", "task.ended"]


@pytest.mark.skipif(sys.platform == "win32", reason="the solo pool has no time limits")
def test_a_task_cannot_run_forever(worker_log):
    result = celery_app.send_task("tests.slow", [60])
    with pytest.raises(Exception, match="SoftTimeLimitExceeded"):
        result.get(timeout=WAIT)


def test_redis_keys_are_prefixed(worker_log):
    ping.delay().get(timeout=WAIT)
    with redis.Redis.from_url(TEST_REDIS_URL, decode_responses=True) as client:
        assert [key for key in client.scan_iter() if not key.startswith("vunlera-ai:")] == []
