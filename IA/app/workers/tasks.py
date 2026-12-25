import asyncio
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

from billiard.exceptions import WorkerLostError
from celery import signals

from app.core.config import get_settings
from app.core.context import get_context
from app.core.resources import Resources
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS, RUN_SECONDS, run_test
from app.modules.scans import recovery
from app.modules.scans import runner as scans_runner
from app.workers.celery_app import celery_app
from app.workers.config import LONGEST_TASK_SECONDS


@celery_app.task(name="system.ping")
def ping() -> dict[str, str | None]:
    """Proves that the broker, a worker and the result backend work together."""
    context = get_context()
    return {"status": "ok", "correlationId": context.correlation_id if context else None}


@celery_app.task(
    name="auth_profiles.test",
    ignore_result=True,
    # Its own limits come first: these are for a test that does not respect them.
    soft_time_limit=RUN_SECONDS + 60,
    time_limit=LOST_AFTER_SECONDS,
)
def run_authentication_test(test_id: str) -> None:
    """The broker only carries the identifier: the rest stays in the database."""
    _run(lambda resources: run_test(resources, UUID(test_id)))


@celery_app.task(
    name="scans.run",
    ignore_result=True,
    # The scan stops by itself long before: see its own limits.
    soft_time_limit=LONGEST_TASK_SECONDS - 60,
    time_limit=LONGEST_TASK_SECONDS,
)
def run_scan(scan_id: str) -> None:
    """Delivered twice, it does nothing the second time: a scan runs once."""
    _run(lambda resources: scans_runner.run_scan(resources, UUID(scan_id)))


@celery_app.task(
    name="zap.recover",
    ignore_result=True,
    soft_time_limit=recovery.LONGEST_SECONDS,
    time_limit=recovery.LONGEST_SECONDS + 60,
)
def recover_zap() -> None:
    """Does nothing when no scan was abandoned."""
    _run(recovery.recover_zap)


@signals.worker_ready.connect
def _after_a_restart(**_: Any) -> None:
    recover_zap.apply_async(ignore_result=True, retry=False)


@signals.task_failure.connect(sender=run_scan)
def _after_a_crash(exception: BaseException, **_: Any) -> None:
    """The process of the scan was killed, and its worker goes on."""
    if isinstance(exception, WorkerLostError):
        recover_zap.apply_async(ignore_result=True, retry=False)


def _run(job: Callable[[Resources], Awaitable[None]]) -> None:
    async def run() -> None:
        # Connections belong to an event loop, and each task has its own.
        resources = Resources.create(get_settings())
        try:
            await job(resources)
        finally:
            await resources.close()

    asyncio.run(run())
