from app.core.context import get_context
from app.workers.celery_app import celery_app


@celery_app.task(name="system.ping")
def ping() -> dict[str, str | None]:
    """Proves that the broker, a worker and the result backend work together."""
    context = get_context()
    return {"status": "ok", "correlationId": context.correlation_id if context else None}
