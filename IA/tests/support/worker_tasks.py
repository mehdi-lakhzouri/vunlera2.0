"""Tasks loaded by the test worker only."""

import time
from typing import Any

from app.workers.celery_app import TransientTaskError, celery_app


@celery_app.task(name="tests.flaky", bind=True)
def flaky(self: Any, failures: int) -> int:
    if self.request.retries < failures:
        raise TransientTaskError("password=hunter2 refused")
    return self.request.retries + 1


@celery_app.task(name="tests.broken")
def broken() -> None:
    raise ValueError("final failure")


@celery_app.task(name="tests.slow")
def slow(seconds: float) -> str:
    time.sleep(seconds)
    return "finished"
