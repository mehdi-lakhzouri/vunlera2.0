"""Identifiers that follow one request, from the HTTP call to the worker."""

import re
from contextvars import ContextVar
from dataclasses import dataclass
from uuid import uuid4

_CORRELATION_ID_FORMAT = re.compile(r"[\w.-]{8,64}", re.ASCII)


@dataclass(frozen=True, slots=True)
class RequestContext:
    request_id: str
    correlation_id: str


_current: ContextVar[RequestContext | None] = ContextVar("request_context", default=None)


def new_context(incoming_correlation_id: str | None = None) -> RequestContext:
    """The request ID is always ours; only a well-formed correlation ID is kept."""
    request_id = str(uuid4())
    if incoming_correlation_id and _CORRELATION_ID_FORMAT.fullmatch(incoming_correlation_id):
        return RequestContext(request_id, incoming_correlation_id)
    return RequestContext(request_id, request_id)


def get_context() -> RequestContext | None:
    return _current.get()


def set_context(context: RequestContext | None) -> None:
    _current.set(context)
