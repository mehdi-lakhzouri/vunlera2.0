import asyncio
from collections.abc import Awaitable, Callable
from uuid import UUID

from app.core.config import get_settings
from app.core.context import get_context
from app.core.resources import Resources
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS, RUN_SECONDS, run_test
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
    _run(run_test, test_id)


@celery_app.task(
    name="scans.run",
    ignore_result=True,
    # The scan stops by itself long before: see its own limits.
    soft_time_limit=LONGEST_TASK_SECONDS - 60,
    time_limit=LONGEST_TASK_SECONDS,
)
def run_scan(scan_id: str) -> None:
    """Delivered twice, it does nothing the second time: a scan runs once."""
    _run(scans_runner.run_scan, scan_id)


def _run(job: Callable[[Resources, UUID], Awaitable[None]], identifier: str) -> None:
    async def run() -> None:
        # Connections belong to an event loop, and each task has its own.
        resources = Resources.create(get_settings())
        try:
            await job(resources, UUID(identifier))
        finally:
            await resources.close()

    asyncio.run(run())
