"""The requests and the answers that ZAP remembers, until its session is erased."""

from datetime import UTC, datetime, timedelta
from typing import Any, cast

from pydantic import BaseModel, ConfigDict

from app.integrations.zap.session import ZapSession, unreadable

_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


class Exchange(BaseModel):
    """A request and its answer, as they were. Holds the secrets of the application."""

    model_config = ConfigDict(frozen=True)

    # The first line, then the headers. ZAP writes the whole address in a request.
    request_head: str
    request_body: str = ""
    response_head: str = ""
    response_body: str = ""
    # None: a report does not tell them.
    sent_at: datetime | None = None
    duration_ms: int | None = None


async def exchange(zap: ZapSession, message_id: int) -> Exchange:
    """Only reads: nothing is sent to the application."""
    message = (await zap.view("core", "message", id=str(message_id))).get("message")
    if not isinstance(message, dict):
        raise unreadable()
    told = cast("dict[str, Any]", message)
    sent = _number(told.get("timestamp"))
    return Exchange(
        request_head=str(told.get("requestHeader", "")),
        request_body=str(told.get("requestBody", "")),
        response_head=str(told.get("responseHeader", "")),
        response_body=str(told.get("responseBody", "")),
        sent_at=_EPOCH + timedelta(milliseconds=sent) if sent else None,
        duration_ms=_number(told.get("rtt")),
    )


def _number(value: object) -> int | None:
    text = str(value)
    # Up to the year 5138 in milliseconds.
    return int(text) if text.isdecimal() and len(text) < 15 else None
