"""How ZAP attacks, beyond the policy: time, speed, inputs, and changes to the rules.

Every setting is an option of the active scanner of ZAP 2.17, except `requests_per_second`,
a rate limit of its network add-on.
"""

from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, Field, model_validator

from app.core.responses import ApiModel

# INSANE sends too many requests for any application: no scan has it.
type Strength = Literal["LOW", "MEDIUM", "HIGH"]
type Threshold = Literal["LOW", "MEDIUM", "HIGH"]


class AttackInput(StrEnum):
    """Where ZAP writes its attacks."""

    QUERY = "QUERY"
    POST_DATA = "POST_DATA"
    # A body that ZAP does not know how to read.
    PLAIN_BODY = "PLAIN_BODY"
    COOKIES = "COOKIES"
    HEADERS = "HEADERS"
    URL_PATH = "URL_PATH"


class BodyFormat(StrEnum):
    """Bodies whose values ZAP can attack one by one."""

    MULTIPART = "MULTIPART"
    XML = "XML"
    JSON = "JSON"
    GWT = "GWT"
    ODATA = "ODATA"
    DWR = "DWR"


class ParameterLocation(StrEnum):
    ANY = "ANY"
    QUERY = "QUERY"
    POST_DATA = "POST_DATA"
    JSON = "JSON"
    COOKIE = "COOKIE"
    HEADER = "HEADER"
    URL_PATH = "URL_PATH"


def _name(value: str) -> str:
    # ZAP looks for \Qthe name\E.
    if not value.isprintable() or "\\E" in value:
        raise ValueError(r"must be printable, without \E")
    return value


class ExcludedParameter(ApiModel):
    name: Annotated[str, Field(min_length=1, max_length=100), AfterValidator(_name)] = Field(
        description="Its exact name."
    )
    location: ParameterLocation = ParameterLocation.ANY


class ActiveRule(ApiModel):
    plugin_id: int = Field(ge=0, le=2_147_483_647, description="In the policy.")
    attack_strength: Strength = Field(description="How many requests it sends.")
    alert_threshold: Literal["OFF", "LOW", "MEDIUM", "HIGH"] = Field(
        description="OFF: the rule does not run."
    )


class ActiveScan(ApiModel):
    """Its rules come from the policy. A change to one of them never touches the policy."""

    max_duration_minutes: int = Field(default=30, ge=1, le=120)
    max_rule_duration_minutes: int = Field(
        default=5, ge=1, le=60, description="Then ZAP goes on with the next rule."
    )
    thread_count: int = Field(default=4, ge=1, le=20)
    max_alerts_per_rule: int = Field(default=25, ge=1, le=100)
    requests_per_second: int | None = Field(
        default=None,
        ge=1,
        le=200,
        description="Of ZAP, spiders included. Null: as fast as the application answers.",
    )

    inputs: list[AttackInput] = Field(
        default=[AttackInput.QUERY, AttackInput.POST_DATA, AttackInput.PLAIN_BODY],
        min_length=1,
        max_length=len(AttackInput),
    )
    body_formats: list[BodyFormat] = Field(default=list(BodyFormat), max_length=len(BodyFormat))
    excluded_parameters: list[ExcludedParameter] = Field(
        default_factory=list[ExcludedParameter], max_length=50, description="Never attacked."
    )
    handle_anti_csrf_tokens: bool = Field(
        default=True,
        description="Asks for a new token when a request needs one. ZAP then advises one thread.",
    )
    scan_all_headers: bool = Field(
        default=False, description="Also for the requests without a parameter."
    )
    scan_null_json_values: bool = False
    add_query_parameter: bool = Field(
        default=False, description="To the pages that have none, so that they are attacked."
    )
    encode_cookie_values: bool = False
    identify_requests: bool = Field(
        default=False, description="Adds a header with the number of the rule to each request."
    )

    attack_strength: Strength | None = Field(
        default=None, description="Of every rule that is not in rules. Null: as in the policy."
    )
    alert_threshold: Threshold | None = Field(
        default=None, description="Of every rule that is not in rules. Null: as in the policy."
    )
    rules: list[ActiveRule] = Field(
        default_factory=list[ActiveRule], max_length=300, description="The exceptions."
    )

    @model_validator(mode="after")
    def _once(self) -> Self:
        parameters = {(p.name, p.location) for p in self.excluded_parameters}
        for listed, different in (
            (self.inputs, set(self.inputs)),
            (self.body_formats, set(self.body_formats)),
            (self.excluded_parameters, parameters),
            (self.rules, {rule.plugin_id for rule in self.rules}),
        ):
            if len(listed) != len(different):
                raise ValueError("the same choice is listed twice")
        return self

    @property
    def changes_rules(self) -> bool:
        return bool(self.rules or self.attack_strength or self.alert_threshold)
