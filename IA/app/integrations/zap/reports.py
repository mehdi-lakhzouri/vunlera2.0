"""The JSON report of ZAP: its template "Traditional JSON", with or without the messages.

Its texts come from an application that somebody else scanned: nothing in it is trusted.
"""

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from app.integrations.zap.history import Exchange
from app.integrations.zap.passive import RaisedAlert

_RISKS = ("Informational", "Low", "Medium", "High")
_CONFIDENCES = ("False Positive", "Low", "Medium", "High", "Confirmed")

_Text = Annotated[str, BeforeValidator(lambda value: value or "")]
_Number = Annotated[int, Field(ge=0, le=2_147_483_647)]


def _date(value: object) -> datetime | None:
    """A report without a date that can be read is still a report."""
    try:
        date = datetime.fromisoformat(str(value))
        # Without a time zone, nobody knows when it was.
        return date.astimezone(UTC) if date.tzinfo else None
    except (ValueError, OverflowError):
        return None


class _Instance(BaseModel):
    model_config = ConfigDict(extra="ignore")

    uri: str
    method: _Text = ""
    param: _Text = ""
    attack: _Text = ""
    evidence: _Text = ""
    other: _Text = Field(default="", alias="otherinfo")
    # Only in "Traditional JSON with Requests and Responses".
    request_head: _Text = Field(default="", alias="request-header")
    request_body: _Text = Field(default="", alias="request-body")
    response_head: _Text = Field(default="", alias="response-header")
    response_body: _Text = Field(default="", alias="response-body")

    @property
    def exchange(self) -> Exchange | None:
        if not self.request_head:
            return None
        return Exchange(
            request_head=self.request_head,
            request_body=self.request_body,
            response_head=self.response_head,
            response_body=self.response_body,
        )


class _Alert(BaseModel):
    model_config = ConfigDict(extra="ignore")

    plugin_id: _Number = Field(alias="pluginid")
    alert_ref: str | None = Field(default=None, alias="alertRef", max_length=40)
    name: str = Field(alias="alert", min_length=1)
    risk: int = Field(alias="riskcode", ge=0, lt=len(_RISKS))
    confidence: int = Field(ge=0, lt=len(_CONFIDENCES))
    cwe_id: str | int | None = Field(default=None, alias="cweid")
    wasc_id: str | int | None = Field(default=None, alias="wascid")
    instances: list[_Instance]


class _Site(BaseModel):
    model_config = ConfigDict(extra="ignore")

    alerts: list[_Alert]


class ZapReport(BaseModel):
    """What ZAP adds to it later is ignored."""

    model_config = ConfigDict(extra="ignore")

    program: str = Field(alias="@programName", pattern="ZAP")
    created: Annotated[datetime | None, BeforeValidator(_date)] = Field(
        default=None, description="When ZAP wrote it. Null: unknown."
    )
    sites: list[_Site] = Field(alias="site")

    def alerts(self) -> Iterator[RaisedAlert]:
        """One for each address, as ZAP raises them."""
        for site in self.sites:
            for alert in site.alerts:
                for instance in alert.instances:
                    yield RaisedAlert(
                        pluginId=alert.plugin_id,
                        alertRef=alert.alert_ref or str(alert.plugin_id),
                        name=alert.name,
                        risk=_RISKS[alert.risk],
                        confidence=_CONFIDENCES[alert.confidence],
                        cweid=_number(alert.cwe_id),
                        wascid=_number(alert.wasc_id),
                        url=instance.uri,
                        method=instance.method,
                        param=instance.param,
                        attack=instance.attack,
                        evidence=instance.evidence,
                        other=instance.other,
                        exchange=instance.exchange,
                    )


def _number(value: str | int | None) -> int | None:
    text = str(value)
    return int(text) if text.isdecimal() and len(text) < 10 else None
