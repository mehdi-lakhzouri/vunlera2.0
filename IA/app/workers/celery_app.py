"""Worker entry point: `uv run celery -A app.workers.celery_app worker`."""

from celery import Celery, Task

from app.core.config import get_settings
from app.modules.mcp.addresses import server_urls
from app.workers.config import celery_options
from app.workers.lifecycle import connect_lifecycle

settings = get_settings()
server_urls(settings)  # Refuses to start with a wrong one, as the API does.


class TransientTaskError(Exception):
    """Raise it for a failure worth retrying. Any other exception is final."""


class BaseTask(Task):  # pyright: ignore[reportMissingTypeArgument]
    abstract = True
    autoretry_for = (TransientTaskError,)
    max_retries = settings.worker_max_retries
    retry_backoff = settings.worker_retry_backoff_seconds
    retry_backoff_max = settings.worker_retry_backoff_max_seconds
    retry_jitter = True


celery_app = Celery("vunlera-ai", task_cls=BaseTask, include=["app.workers.tasks"])
celery_app.conf.update(celery_options(settings))
connect_lifecycle(settings)
