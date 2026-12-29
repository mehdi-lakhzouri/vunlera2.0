"""Structured logs: readable in development, JSON in production.

Field names match backend-next (`eventType`, `requestId`, ...), so that one query
finds a request in both services.
"""

import logging
import sys
from typing import TextIO

import structlog
from structlog.types import EventDict, Processor, WrappedLogger

from app.core.config import Settings
from app.core.context import get_context
from app.core.redaction import redact

SERVICE_NAME = "vunlera-ai"

_KEY_NAMES = {
    "logger": "module",
    "event_type": "eventType",
    "error_code": "errorCode",
    "status_code": "statusCode",
    "duration_ms": "durationMs",
    "task_id": "taskId",
    "task_name": "taskName",
    "actor_id": "actorId",
    "project_id": "projectId",
}

# Loggers that configure themselves; they must go through the root handler.
_TAKEN_OVER = ("uvicorn", "uvicorn.error", "uvicorn.access", "celery", "alembic", "sqlalchemy")

# Too chatty below these levels. Celery also writes task arguments in DEBUG.
_QUIETER = {
    "celery": logging.INFO,
    "redis": logging.INFO,
    "asyncio": logging.INFO,
    "kombu": logging.WARNING,
    "httpx": logging.WARNING,
    "httpcore": logging.WARNING,
    "httpx2": logging.WARNING,
    "httpcore2": logging.WARNING,
    # They write prompts and answers below these levels.
    "openai": logging.WARNING,
    "LiteLLM": logging.CRITICAL,
    # The MCP SDK, under two names. It writes the messages and the addresses, at every level.
    "mcp": logging.CRITICAL,
    "client": logging.CRITICAL,
}


def _add_context(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
    if context := get_context():
        event.setdefault("requestId", context.request_id)
        event.setdefault("correlationId", context.correlation_id)
    return event


def _rename_keys(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
    return {_KEY_NAMES.get(key, key): value for key, value in event.items()}


def _redact_event(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
    return redact(event)


def _shared_processors() -> list[Processor]:
    return [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.PositionalArgumentsFormatter(),
        _add_context,
        _rename_keys,
    ]


def _final_processors(settings: Settings) -> list[Processor]:
    """`format_exc_info` runs before redaction: tracebacks can hold a DSN."""
    remove_meta = structlog.stdlib.ProcessorFormatter.remove_processors_meta
    if settings.log_format == "console":
        return [
            remove_meta,
            structlog.processors.TimeStamper(fmt="%H:%M:%S", utc=False),
            structlog.processors.format_exc_info,
            _redact_event,
            structlog.dev.ConsoleRenderer(colors=sys.stdout.isatty()),
        ]

    def add_service(_logger: WrappedLogger, _name: str, event: EventDict) -> EventDict:
        return {"service": SERVICE_NAME, "environment": settings.app_env.value, **event}

    return [
        remove_meta,
        add_service,
        structlog.processors.TimeStamper(fmt="iso", utc=True, key="timestamp"),
        structlog.processors.format_exc_info,
        structlog.processors.EventRenamer("message"),
        _redact_event,
        structlog.processors.JSONRenderer(ensure_ascii=False),
    ]


def configure_logging(settings: Settings, stream: TextIO | None = None) -> None:
    shared = _shared_processors()
    structlog.configure(
        processors=[
            structlog.stdlib.filter_by_level,
            *shared,
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=False,
    )

    handler = logging.StreamHandler(stream or sys.stdout)
    handler.setFormatter(
        structlog.stdlib.ProcessorFormatter(
            foreign_pre_chain=shared, processors=_final_processors(settings)
        )
    )
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(settings.log_level)

    for name in _TAKEN_OVER:
        logger = logging.getLogger(name)
        logger.handlers = []
        logger.propagate = True
    # RequestContextMiddleware writes the access log, with the request ID.
    logging.getLogger("uvicorn.access").disabled = True
    for name, floor in _QUIETER.items():
        logging.getLogger(name).setLevel(max(floor, root.level))


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    return structlog.stdlib.get_logger(name)
