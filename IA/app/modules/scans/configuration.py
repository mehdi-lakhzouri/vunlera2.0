"""What a scan may be asked to do: types, presets, limits and mandatory protections.

The bounds of each field are the limits of the server. In ZAP a zero often means "no
limit": it is never accepted. Every setting exists in the API of ZAP 2.17, except
`max_wait_minutes`, which is ours.
"""

import hashlib
import json
from dataclasses import dataclass
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import Field, model_validator

from app.core.exceptions import invalid
from app.core.responses import ApiModel
from app.integrations.zap.enums import ZapAlertThreshold, ZapAttackStrength
from app.modules.auth_profiles.enums import AuthMethod
from app.modules.scans.active_settings import ActiveScan
from app.modules.scans.enums import ApiFormat, ScanBrowser, ScanPreset, ScanType

_Minutes = Annotated[int, Field(ge=1, le=30)]
_Depth = Annotated[int, Field(ge=1, le=10)]
_Children = Annotated[int, Field(ge=1, le=100, description="Pages below one page.")]
_Browsers = Annotated[int, Field(ge=1, le=4, description="Windows opened together.")]


# The settings. Their defaults are the preset BALANCED, from which CUSTOM starts.


class TraditionalSpider(ApiModel):
    """Follows the links of the HTML."""

    enabled: bool = True
    max_duration_minutes: _Minutes = 5
    max_depth: _Depth = 5
    max_children: _Children = 50
    thread_count: int = Field(default=5, ge=1, le=8)
    max_parse_size_bytes: int = Field(
        default=524_288, ge=65_536, le=10_485_760, description="Larger pages are skipped."
    )


class ClientSpider(ApiModel):
    """Explores with a browser. ZAP recommends it for modern applications."""

    enabled: bool = True
    browser: ScanBrowser = ScanBrowser.FIREFOX_HEADLESS
    max_duration_minutes: _Minutes = 5
    max_depth: _Depth = 5
    max_children: _Children = 50
    browser_count: _Browsers = 2


class AjaxSpider(ApiModel):
    """The other browser spider: it clicks on what each page shows."""

    enabled: bool = False
    browser: ScanBrowser = ScanBrowser.FIREFOX_HEADLESS
    max_duration_minutes: _Minutes = 5
    max_depth: _Depth = 5
    max_states: int = Field(default=50, ge=1, le=500, description="Different pages to reach.")
    browser_count: _Browsers = 1


class PassiveRule(ApiModel):
    plugin_id: int = Field(ge=0, le=2_147_483_647, description="In the catalog of rules.")
    alert_threshold: Literal["OFF", "LOW", "MEDIUM", "HIGH"] = Field(
        description="OFF: the rule does not run."
    )


class PassiveScan(ApiModel):
    """Analyses the traffic of the spiders."""

    alert_threshold: Literal["LOW", "MEDIUM", "HIGH"] = Field(
        default="MEDIUM", description="Of every rule that is not in rules. LOW reports more."
    )
    max_alerts_per_rule: int = Field(default=25, ge=1, le=100)
    max_body_size_bytes: int = Field(default=2_621_440, ge=65_536, le=10_485_760)
    max_wait_minutes: _Minutes = Field(
        default=10, description="For the analysis to end, once the spiders have."
    )
    rules: list[PassiveRule] = Field(
        default_factory=list[PassiveRule], max_length=200, description="The exceptions."
    )

    @model_validator(mode="after")
    def _once(self) -> Self:
        if len({rule.plugin_id for rule in self.rules}) != len(self.rules):
            raise ValueError("a rule is listed twice")
        return self


class ScanSettings(ApiModel):
    """As a customization, only what was sent differs from BALANCED."""

    traditional_spider: TraditionalSpider = Field(default_factory=TraditionalSpider)
    client_spider: ClientSpider = Field(default_factory=ClientSpider)
    ajax_spider: AjaxSpider = Field(default_factory=AjaxSpider)
    passive_scan: PassiveScan = Field(default_factory=PassiveScan)
    active_scan: ActiveScan = Field(default_factory=ActiveScan)


BALANCED = ScanSettings()
FAST = ScanSettings(
    traditional_spider=TraditionalSpider(
        max_duration_minutes=2,
        max_depth=2,
        max_children=20,
        thread_count=3,
        max_parse_size_bytes=262_144,
    ),
    client_spider=ClientSpider(enabled=False),
    passive_scan=PassiveScan(max_alerts_per_rule=10, max_wait_minutes=5),
    active_scan=ActiveScan(
        max_duration_minutes=10, max_rule_duration_minutes=2, max_alerts_per_rule=10
    ),
)
PRESETS = {ScanPreset.FAST: FAST, ScanPreset.BALANCED: BALANCED, ScanPreset.CUSTOM: BALANCED}


# The types


@dataclass(frozen=True, slots=True)
class Stages:
    """What a type of scan does besides exploring."""

    passive_scan: bool
    active_scan: bool


STAGES = {
    ScanType.DISCOVERY: Stages(passive_scan=False, active_scan=False),
    ScanType.BASELINE: Stages(passive_scan=True, active_scan=False),
    ScanType.ACTIVE: Stages(passive_scan=False, active_scan=True),
    ScanType.FULL: Stages(passive_scan=True, active_scan=True),
}


# The effective configuration


class Safeguards(ApiModel):
    """Always applied. No request can hold them, so none can change them."""

    only_in_scope: Literal[True] = True
    # Of the browsers: by default, the client spider lets them load what is out of the scope.
    scope_check: Literal["STRICT"] = "STRICT"
    # Of the traditional spider. A browser may still submit one.
    submit_forms: Literal[False] = False
    avoid_logout: Literal[True] = True


class ScanScope(ApiModel):
    """The scope of the target, as backend-next knows it."""

    revision: int = Field(ge=1)
    base_url: str = Field(max_length=2_048)
    allowed_origins: list[str] = Field(min_length=1, max_length=50)
    include_paths: list[str] = Field(min_length=1, max_length=200)
    exclude_paths: list[str] = Field(max_length=200)


class PolicyReference(ApiModel):
    id: UUID
    name: str
    configuration_hash: str = Field(description="Of the policy when the scan was validated.")


class EffectiveRule(ApiModel):
    """An active rule that runs."""

    plugin_id: int
    attack_strength: ZapAttackStrength
    alert_threshold: ZapAlertThreshold
    changed: bool = Field(description="Not as in the policy.")


class ProfileReference(ApiModel):
    id: UUID
    name: str
    method: AuthMethod
    revision: int
    script_hash: str | None = Field(
        default=None, description="Of the approved script that signs in, when there is one."
    )


class ApiFileReference(ApiModel):
    id: UUID
    name: str
    content_hash: str = Field(description="SHA-256 of what was read in the file.")


class ApiImport(ApiModel):
    """The API that ZAP calls too. One of its address and its file."""

    format: ApiFormat
    address: str | None
    file: ApiFileReference | None
    allow_writes: bool = Field(
        description="Whether the operations that may change data are called."
    )


class EffectiveConfiguration(ApiModel):
    """Preset, then customization, then safeguards. All that a later execution needs."""

    version: Literal[1] = 1
    type: ScanType
    preset: ScanPreset
    scope: ScanScope
    traditional_spider: TraditionalSpider
    client_spider: ClientSpider | None = Field(description="Null: an older active scan.")
    ajax_spider: AjaxSpider | None = Field(description="Null: an older active scan.")
    api_import: ApiImport | None = Field(default=None, description="Null: no API is described.")
    passive_scan: PassiveScan | None = Field(description="Null: not for this type.")
    active_policy: PolicyReference | None
    active_scan: ActiveScan | None = Field(default=None, description="Null: not for this type.")
    active_rules: list[EffectiveRule] = Field(
        default_factory=list[EffectiveRule], description="Of the policy, with the changes."
    )
    authentication: ProfileReference | None = Field(description="Null: anonymous.")
    safeguards: Safeguards = Field(default_factory=Safeguards)
    zap_version: str | None = Field(description="Of the ZAP it was checked against.")

    @property
    def explores_with_browsers(self) -> bool:
        return any(spider and spider.enabled for spider in (self.client_spider, self.ajax_spider))

    @property
    def explores(self) -> bool:
        return self.traditional_spider.enabled or self.explores_with_browsers

    @property
    def raises_alerts(self) -> bool:
        return self.passive_scan is not None or self.active_scan is not None

    def digest(self) -> str:
        """The same choices always give the same hash."""
        content = json.dumps(self.model_dump(mode="json", by_alias=True), sort_keys=True)
        return hashlib.sha256(content.encode()).hexdigest()


def resolve(
    scan_type: ScanType, preset: ScanPreset, customization: ScanSettings | None
) -> ScanSettings:
    """The settings of a scan. Refuses choices that contradict each other."""
    if customization is None:
        return PRESETS[preset]
    if preset is not ScanPreset.CUSTOM:
        raise invalid("customization", "is only for the preset CUSTOM")

    stages = STAGES[scan_type]
    sent = customization.model_fields_set
    if "passive_scan" in sent and not stages.passive_scan:
        raise invalid("customization.passiveScan", f"is not for a scan of type {scan_type}")
    if "active_scan" in sent and not stages.active_scan:
        raise invalid("customization.activeScan", f"is not for a scan of type {scan_type}")

    spiders = (
        customization.traditional_spider,
        customization.client_spider,
        customization.ajax_spider,
    )
    if not any(spider.enabled for spider in spiders):
        raise invalid("customization", "needs at least one spider")
    return customization


def limits() -> list[tuple[str, int, int]]:
    """Every bounded setting, read from the models: they are the only source."""
    found: list[tuple[str, int, int]] = []
    for section, group in (
        ("traditionalSpider", TraditionalSpider),
        ("clientSpider", ClientSpider),
        ("ajaxSpider", AjaxSpider),
        ("passiveScan", PassiveScan),
        ("activeScan", ActiveScan),
    ):
        properties: dict[str, Any] = group.model_json_schema()["properties"]
        for name, schema in properties.items():
            # One that may be null has its bounds in the first choice.
            bounds = schema.get("anyOf", [schema])[0]
            if "minimum" in bounds:
                found.append((f"{section}.{name}", bounds["minimum"], bounds["maximum"]))
    return found
