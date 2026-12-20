"""Logs the life of every task and carries the request identifiers across."""

import logging
from typing import Any

import structlog
from celery import signals

from app.core.config import Settings
from app.core.context import RequestContext, get_context, set_context
from app.core.logging import configure_logging, get_logger

logger = get_logger(__name__)

_REQUEST_ID = "vunlera_request_id"
_CORRELATION_ID = "vunlera_correlation_id"


def _attach_context(headers: dict[str, Any] | None = None, **_: Any) -> None:
    context = get_context()
    if headers is not None and context is not None:
        headers[_REQUEST_ID] = context.request_id
        headers[_CORRELATION_ID] = context.correlation_id


def _on_start(task_id: str, task: Any, **_: Any) -> None:
    request = task.request
    set_context(
        RequestContext(
            request_id=request.get(_REQUEST_ID) or task_id,
            correlation_id=request.get(_CORRELATION_ID) or task_id,
        )
    )
    structlog.contextvars.bind_contextvars(task_id=task_id, task_name=task.name)
    logger.info("Task started", event_type="task.started", attempt=request.retries + 1)


def _on_end(state: str | None = None, **_: Any) -> None:
    logger.info("Task ended", event_type="task.ended", state=state)
    structlog.contextvars.clear_contextvars()
    set_context(None)


def _on_retry(reason: object, **_: Any) -> None:
    logger.warning("Task will be retried", event_type="task.retried", reason=str(reason))


def _on_failure(exception: BaseException, **_: Any) -> None:
    logger.error("Task failed", event_type="task.failed", exc_info=exception)


def connect_lifecycle(settings: Settings) -> None:
    def setup_logging(**_: Any) -> None:
        configure_logging(settings)
        # It repeats the events below, with the return value of the task.
        logging.getLogger("celery.app.trace").setLevel(logging.CRITICAL)

    def hide_banner(instance: Any, **_: Any) -> None:
        instance.quiet = instance.quiet or settings.log_format == "json"

    # Weak references would let these handlers be collected.
    signals.celeryd_init.connect(hide_banner, weak=False)
    signals.setup_logging.connect(setup_logging, weak=False)
    signals.before_task_publish.connect(_attach_context, weak=False)
    signals.task_prerun.connect(_on_start, weak=False)
    signals.task_postrun.connect(_on_end, weak=False)
    signals.task_retry.connect(_on_retry, weak=False)
    signals.task_failure.connect(_on_failure, weak=False)
