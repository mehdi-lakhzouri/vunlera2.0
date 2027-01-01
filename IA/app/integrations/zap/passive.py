"""The passive scanner of ZAP, and the alerts it raises.

The queue is global, and an empty queue is the only sign that the analysis ended.
"""

from collections.abc import AsyncIterator
from typing import Annotated, Any, cast

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, ValidationError

from app.integrations.zap.history import Exchange
from app.integrations.zap.session import ZapSession, unreadable

_PAGE = 500
# "Session Management Response Identified". Besides its alerts, it is what tells ZAP where
# the session of a browser is: without it, a session in a header is never found.
SESSION_RULE = 10112


def _identifier(value: object) -> object:
    """ZAP writes 0 or -1 for "none"."""
    return None if str(value) in {"", "0", "-1"} else value


def _number(value: object) -> int | None:
    text = str(value)
    return int(text) if text.isdecimal() and len(text) < 10 else None


def _message(value: object) -> int | None:
    """An alert is worth keeping without its message."""
    return _number(value) or None


class RaisedAlert(BaseModel):
    """An alert, with the values of ZAP. May hold secrets of the application."""

    model_config = ConfigDict(extra="ignore")

    plugin_id: int = Field(alias="pluginId")
    alert_ref: str = Field(alias="alertRef", max_length=40)
    name: str
    risk: str
    confidence: str
    cwe_id: Annotated[int | None, BeforeValidator(_identifier)] = Field(alias="cweid")
    wasc_id: Annotated[int | None, BeforeValidator(_identifier)] = Field(alias="wascid")
    url: str
    method: str
    param: str = ""
    # What an active rule sent. Empty for a passive one.
    attack: str = ""
    evidence: str = ""
    other: str = ""

    # Its number in the session of ZAP, from 0. A report has none.
    zap_id: Annotated[int | None, BeforeValidator(_number)] = Field(default=None, alias="id")
    # In the history of ZAP: what raised the alert, and what an active rule started from.
    message_id: Annotated[int | None, BeforeValidator(_message)] = Field(
        default=None, alias="messageId"
    )
    source_message_id: Annotated[int | None, BeforeValidator(_message)] = Field(
        default=None, alias="sourceMessageId"
    )
    # Of a report, which holds the message itself.
    exchange: Exchange | None = None


async def switch(zap: ZapSession, *, enabled: bool) -> None:
    await zap.action("pscan", "setEnabled", enabled=str(enabled).lower())


async def pending(zap: ZapSession) -> int:
    """The messages that wait for the analysis."""
    return await zap.number("pscan", "recordsToScan")


async def clear_queue(zap: ZapSession) -> None:
    await zap.action("pscan", "clearQueue")


async def alerts_by_risk(zap: ZapSession) -> dict[str, int]:
    """Of the whole session, so of the scan that opened it."""
    summary = (await zap.view("alert", "alertsSummary", baseurl="")).get("alertsSummary")
    if not isinstance(summary, dict):
        raise unreadable()
    try:
        return {name.lower(): int(count) for name, count in cast("dict[str, Any]", summary).items()}
    except (TypeError, ValueError):
        raise unreadable() from None


async def alerts(zap: ZapSession) -> AsyncIterator[list[RaisedAlert]]:
    """Page by page. The first alert of ZAP is the number 1."""
    start = 1
    while True:
        page = await zap.items(
            "alert",
            "alerts",
            baseurl="",
            start=str(start),
            count=str(_PAGE),
            # ZAP leaves out by itself those it marks so.
            falsePositive="true",
        )
        try:
            yield [RaisedAlert.model_validate(alert) for alert in page]
        except ValidationError:
            raise unreadable() from None
        if len(page) < _PAGE:
            return
        start += _PAGE
