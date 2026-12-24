import json
import re
from collections.abc import Iterator
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import AfterValidator, ConfigDict, Field, SecretStr, TypeAdapter, field_validator

from app.core.exceptions import invalid
from app.core.responses import ApiModel, Patch, Record
from app.integrations.zap.address import origin_of, parse_origin
from app.modules.auth_profiles.enums import (
    AuthBlocker,
    AuthMethod,
    AuthProfileState,
    AuthProfileStatus,
    AuthScriptStatus,
    AuthTestReason,
    AuthTestStatus,
    AuthTestStep,
    AuthTestVerdict,
)

_COOKIE_NAME = re.compile(r"[!#$%&'*+.^_`|~0-9A-Za-z-]+")
_USERNAME, _PASSWORD = "{%username%}", "{%password%}"


def _text(value: str) -> str:
    value = value.strip()
    if not value.isprintable():
        raise ValueError("must be a single line of printable text")
    return value


def _marker(value: str) -> str:
    # ZAP looks for \Qthe text\E.
    if "\\E" in value:
        raise ValueError(r"cannot hold \E")
    return value


def _address(value: str) -> str:
    value = value.strip()
    if origin_of(value) is None or not value.isascii() or not value.isprintable() or " " in value:
        raise ValueError("must be an http(s) address, without credentials")
    return value


def _page(value: str) -> str:
    """An address that is only requested, so its fragment would be lost."""
    if urlsplit(value).fragment:
        raise ValueError("cannot have a # part")
    return value


Name = Annotated[str, Field(min_length=1, max_length=120), AfterValidator(_text)]
Role = Annotated[str, Field(min_length=1, max_length=80), AfterValidator(_text)]
Identity = Annotated[str, Field(min_length=1, max_length=160), AfterValidator(_text)]
Marker = Annotated[
    str, Field(min_length=3, max_length=200), AfterValidator(_text), AfterValidator(_marker)
]
Address = Annotated[str, Field(max_length=500), AfterValidator(_address)]
Page = Annotated[Address, AfterValidator(_page)]
Wait = Annotated[int, Field(ge=1, le=20, description="Seconds left to the page to appear.")]
Template = Annotated[str, Field(min_length=1, max_length=2_000)]


def _with_placeholders(value: str) -> str:
    if _USERNAME not in value or _PASSWORD not in value:
        raise ValueError(f"must hold {_USERNAME} and {_PASSWORD}")
    return value


class BrowserConfiguration(ApiModel):
    """ZAP opens the page in Firefox, and fills in the form. The session is detected."""

    method: Literal[AuthMethod.BROWSER]
    login_url: Address
    wait_seconds: Wait = 5


class HttpConfiguration(ApiModel):
    method: Literal[AuthMethod.HTTP]
    realm: str = Field(default="", max_length=120, description="Empty: any.")

    _check_realm = field_validator("realm")(_text)


class FormConfiguration(ApiModel):
    """The session is held by cookies."""

    method: Literal[AuthMethod.FORM]
    login_url: Page
    request_body: Annotated[Template, AfterValidator(_with_placeholders)] = (
        f"username={_USERNAME}&password={_PASSWORD}"
    )


class JsonConfiguration(ApiModel):
    method: Literal[AuthMethod.JSON]
    login_url: Page
    request_body: Annotated[Template, AfterValidator(_with_placeholders)] = (
        f'{{"username": "{_USERNAME}", "password": "{_PASSWORD}"}}'
    )
    token_path: str | None = Field(
        default=None,
        max_length=120,
        pattern=r"^[A-Za-z0-9_\-]+(\.[A-Za-z0-9_\-]+)*$",
        description="Where the answer holds the token, such as data.token. Null: cookies.",
    )
    token_header: str = Field(default="Authorization", max_length=60, pattern=r"^[A-Za-z0-9\-]+$")
    token_prefix: str = Field(default="Bearer ", max_length=20, pattern=r"^[A-Za-z0-9 _\-]*$")

    @field_validator("request_body")
    @classmethod
    def _check_json(cls, value: str) -> str:
        try:
            content: object = json.loads(value)
        except ValueError:
            content = None
        if not isinstance(content, dict):
            raise ValueError("must be a JSON object")
        return value


class ManualConfiguration(ApiModel):
    method: Literal[AuthMethod.MANUAL]


class AiConfiguration(ApiModel):
    """ZAP sends the login page to the model configured in ZAP, never the credentials."""

    method: Literal[AuthMethod.AI_ASSISTED]
    login_url: Address
    wait_seconds: Wait = 5
    hint: str = Field(default="", max_length=300, description="Sent to the model. No credential.")

    _check_hint = field_validator("hint")(_text)


Configuration = Annotated[
    BrowserConfiguration
    | HttpConfiguration
    | FormConfiguration
    | JsonConfiguration
    | ManualConfiguration
    | AiConfiguration,
    Field(discriminator="method"),
]


class Verification(ApiModel):
    """The proof. A status 200, or ZAP being satisfied, is not one."""

    proof_url: Page = Field(description="A page that needs an account.")
    logged_in_text: Marker = Field(description="Only visible there once signed in.")
    logged_out_text: Marker | None = Field(
        default=None, description="Its presence means that nobody is signed in."
    )
    identity_text: Marker | None = Field(
        default=None, description="Tells that it is the expected account, such as its name."
    )
    logout_url: Page | None = Field(
        default=None, description="Closes the session after a test. A GET address."
    )


configuration_adapter: TypeAdapter[Configuration] = TypeAdapter(Configuration)


def addresses(
    configuration: Configuration, verification: Verification
) -> Iterator[tuple[str, str]]:
    """Every address, with the name of its field."""
    if login_url := getattr(configuration, "login_url", None):
        yield "configuration.loginUrl", login_url
    yield "verification.proofUrl", verification.proof_url
    if verification.logout_url:
        yield "verification.logoutUrl", verification.logout_url


class Cookie(ApiModel):
    name: str = Field(min_length=1, max_length=120)
    value: SecretStr = Field(max_length=4_096)

    @field_validator("name")
    @classmethod
    def _check_name(cls, name: str) -> str:
        if not _COOKIE_NAME.fullmatch(name):
            raise ValueError("is not the name of a cookie")
        return name

    @field_validator("value")
    @classmethod
    def _check_value(cls, value: SecretStr) -> SecretStr:
        text = value.get_secret_value()
        if not all("!" <= character <= "~" and character != ";" for character in text):
            raise ValueError("is not the value of a cookie")
        return value


class Credentials(ApiModel):
    """A user name and a password, or the cookies of an open session."""

    username: SecretStr | None = Field(default=None, min_length=1, max_length=200)
    password: SecretStr | None = Field(default=None, min_length=1, max_length=500)
    cookies: list[Cookie] | None = Field(default=None, min_length=1, max_length=20)

    def check(self, method: AuthMethod) -> None:
        manual = method is AuthMethod.MANUAL
        if manual and (self.cookies is None or self.username or self.password):
            raise invalid("credentials", "must hold cookies, and nothing else")
        if not manual and (self.cookies or not self.username or not self.password):
            raise invalid("credentials", "must hold a user name and a password")

    def to_secret(self) -> SecretStr:
        content = {
            "username": self.username.get_secret_value() if self.username else "",
            "password": self.password.get_secret_value() if self.password else "",
            "cookies": {c.name: c.value.get_secret_value() for c in self.cookies or []},
        }
        return SecretStr(json.dumps(content))


class CredentialsIn(Credentials):
    dedicated_account: Literal[True] = Field(
        description="The caller states that this account only exists for tests."
    )


NewId = Annotated[UUID, Field(description="Chosen by backend-next, which audits it first.")]


class AuthProfileIn(ApiModel):
    id: NewId
    name: Name
    role: Role
    test_identity: Identity
    configuration: Configuration
    verification: Verification
    credentials: CredentialsIn | None = Field(
        default=None, description="Needed before the first test."
    )


class AuthProfilePatch(Patch):
    name: Name | None = None
    role: Role | None = None
    test_identity: Identity | None = None
    configuration: Configuration | None = None
    verification: Verification | None = None


class DuplicateIn(ApiModel):
    id: NewId
    name: Name


class ApproveScriptIn(ApiModel):
    hash: str = Field(pattern=r"^[0-9a-f]{64}$", description="Of the script that was read.")


class StartTestIn(ApiModel):
    """What backend-next authorizes, after its own checks."""

    allowed_origins: list[Address] = Field(min_length=1, max_length=50)
    authorized_until: datetime | None = Field(
        default=None, description="End of the engagement, when it has one."
    )

    @field_validator("allowed_origins")
    @classmethod
    def _origins(cls, values: list[str]) -> list[str]:
        origins: set[str] = set()
        for value in values:
            origin = parse_origin(value)
            if origin is None:
                raise ValueError("must contain origins only")
            origins.add(origin)
        return sorted(origins)


class _Query(ApiModel):
    # The target comes in the same query.
    model_config = ConfigDict(extra="ignore")


class ProfilesQuery(_Query):
    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)
    search: str | None = Field(
        default=None, max_length=120, description="Part of a name, a role or an identity."
    )
    method: AuthMethod | None = None
    status: AuthProfileStatus | None = None
    state: AuthProfileState = AuthProfileState.ACTIVE


class TestsQuery(_Query):
    page: int = Field(default=1, ge=1, le=1_000)
    limit: int = Field(default=20, ge=1, le=100)


class PageObservation(ApiModel):
    """What the proof page answered."""

    status: int
    logged_in_text: bool
    logged_out_text: bool | None = Field(default=None, description="Null: not configured.")
    identity_text: bool | None = Field(default=None, description="Null: not configured.")


class Observations(ApiModel):
    """The sanitized result of a test."""

    anonymous: PageObservation | None = None
    authenticated: PageObservation | None = None
    out_of_scope_origins: list[str] = Field(default_factory=list[str])
    used_ai: bool = False
    session_closed: bool | None = Field(
        default=None, description="Of the application. Null: no logout address, or not signed in."
    )
    zap_cleaned: bool = Field(default=True, description="False: the next test finishes the job.")


class AuthTestOut(Record):
    id: UUID
    profile_id: UUID
    profile_revision: int
    scope_revision: int
    status: AuthTestStatus
    step: AuthTestStep | None
    verdict: AuthTestVerdict | None
    reason: AuthTestReason | None
    observations: Observations | None
    cancel_requested_at: datetime | None
    requested_by: UUID | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class AuthTestPageOut(ApiModel):
    items: list[AuthTestOut]
    total: int


class AuthScriptSummary(ApiModel):
    status: AuthScriptStatus
    hash: str
    generated_at: datetime
    approved_at: datetime | None
    approved_by: UUID | None


class AuthScriptOut(AuthScriptSummary):
    content: str = Field(description="Zest, a JSON format. It holds no credential.")


class AuthProfileOut(ApiModel):
    """Never the credentials, not even the user name."""

    id: UUID
    project_id: UUID
    target_id: UUID
    name: str
    role: str
    test_identity: str
    method: AuthMethod
    configuration: Configuration
    verification: Verification
    revision: int
    status: AuthProfileStatus
    verified_at: datetime | None = Field(description="Of the last VERIFIED test, even if stale.")
    has_credentials: bool
    credentials_updated_at: datetime | None
    script: AuthScriptSummary | None
    last_test: AuthTestOut | None
    enabled: bool
    archived_at: datetime | None
    deleted_at: datetime | None
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime


class AuthProfilePageOut(ApiModel):
    items: list[AuthProfileOut]
    total: int


class AuthMethodOut(ApiModel):
    method: AuthMethod
    available: bool
    missing_add_ons: list[str]
    blockers: list[AuthBlocker]


class AuthCapabilitiesOut(ApiModel):
    """A profile can always be written. Only its test needs all this."""

    blockers: list[AuthBlocker] = Field(description="Common to every method.")
    methods: list[AuthMethodOut]


class CountOut(ApiModel):
    count: int
