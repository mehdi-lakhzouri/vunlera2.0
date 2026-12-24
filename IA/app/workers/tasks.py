import asyncio
from uuid import UUID

from app.core.config import get_settings
from app.core.context import get_context
from app.core.resources import Resources
from app.modules.auth_profiles.runner import LOST_AFTER_SECONDS, RUN_SECONDS, run_test
from app.workers.celery_app import celery_app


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

    async def run() -> None:
        # Connections belong to an event loop, and each task has its own.
        resources = Resources.create(get_settings())
        try:
            await run_test(resources, UUID(test_id))
        finally:
            await resources.close()

    asyncio.run(run())
