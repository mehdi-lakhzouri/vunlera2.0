"""Calls to the ZAP API: https://www.zaproxy.org/docs/api/.

ZAP closes the connection without an answer when the key is wrong, and also when the
address of the caller is not allowed. Its home page needs no key: it tells the two
apart.
"""

import json
from collections.abc import Collection
from types import TracebackType
from typing import Annotated, Any, Self, cast
from urllib.parse import urlencode
from uuid import uuid4

import httpx
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr, ValidationError

from app.integrations.zap.enums import (
    ZapAlertThreshold,
    ZapAttackStrength,
    ZapCheckStatus,
    ZapRuleType,
)

_KEY_HEADER = "X-ZAP-API-Key"
# Everything a spider found comes in one answer.
_MAX_RESPONSE_BYTES = 20 * 1_048_576
_SCANNERS = {ZapRuleType.ACTIVE: "ascan", ZapRuleType.PASSIVE: "pscan"}

# ZAP writes 0 or -1 for "none".
type _Identifier = Annotated[int, AfterValidator(lambda value: value if value > 0 else None)]


class ZapError(Exception):
    """The message is ours: what ZAP or the network said may name hosts."""

    def __init__(self, status: ZapCheckStatus, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message

    @property
    def may_pass(self) -> bool:
        """No answer at all: a busy ZAP is late, or hangs up. The same call may work later.
        Only to repeat what reads or stops.
        """
        return self.status in (ZapCheckStatus.TIMEOUT, ZapCheckStatus.UNREACHABLE)


class ZapCallError(ZapError):
    """ZAP understood the call, and refused it."""

    def __init__(self, code: str | None) -> None:
        super().__init__(ZapCheckStatus.UNKNOWN_ERROR, "ZAP refused the operation.")
        # Of the API of ZAP, such as `internal_error`.
        self.code = code

    @property
    def may_pass(self) -> bool:
        """ZAP fails when it reads a list that its own scan is changing."""
        return self.code == "internal_error"


class _ConnectionClosedError(Exception):
    """The server hung up instead of answering."""


class AddOn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=100)
    name: str = Field(max_length=200)
    version: str = Field(max_length=40)
    status: str = Field(max_length=20, description="Maturity: release, beta or alpha.")


class InstalledRule(BaseModel):
    """A scan rule. Its strength and threshold belong to a policy, not to the rule."""

    model_config = ConfigDict(extra="ignore")

    # Directory Browsing is the rule 0.
    id: int = Field(ge=0, le=2_147_483_647)
    name: str = Field(min_length=1, max_length=300)
    status: str | None = Field(default=None, max_length=20)
    # Passive rules have neither.
    cwe_id: _Identifier | None = Field(default=None, alias="cweId")
    wasc_id: _Identifier | None = Field(default=None, alias="wascId")


class _InstalledRules(BaseModel):
    scanners: list[InstalledRule] = Field(min_length=1)


class PolicyRule(BaseModel):
    """How a policy sets an active rule. Also the content of `rules_config`."""

    model_config = ConfigDict(extra="ignore", frozen=True, populate_by_name=True)

    plugin_id: int = Field(alias="id", ge=0, le=2_147_483_647)
    enabled: bool
    attack_strength: ZapAttackStrength = Field(alias="attackStrength")
    alert_threshold: ZapAlertThreshold = Field(alias="alertThreshold")
    # Rules that must run before this one.
    dependencies: list[int]
    dependencies_available: bool = Field(alias="allDependenciesAvailable")


class _PolicyNames(BaseModel):
    # ZAP creates a policy when it has none.
    names: list[Annotated[str, Field(min_length=1, max_length=255)]] = Field(
        alias="scanPolicyNames", min_length=1, max_length=200
    )


class _PolicyRules(BaseModel):
    scanners: list[PolicyRule] = Field(min_length=1)


class _Version(BaseModel):
    version: str = Field(min_length=1, max_length=40)


class _InstalledAddOns(BaseModel):
    installed: list[AddOn] = Field(alias="installedAddons")


class _Marketplace(BaseModel):
    add_ons: list[AddOn] = Field(alias="marketplaceAddons")


class _Updates(BaseModel):
    add_ons: list[AddOn] = Field(alias="updatedAddons")


def _unexpected(what: str) -> ZapError:
    return ZapError(ZapCheckStatus.UNKNOWN_ERROR, what)


def _refused() -> ZapError:
    return ZapError(ZapCheckStatus.AUTHENTICATION_FAILED, "ZAP refused the API key.")


def _error_code(body: bytes) -> str | None:
    try:
        content: object = json.loads(body)
    except ValueError:
        return None
    code = cast("dict[str, Any]", content).get("code") if isinstance(content, dict) else None
    return code if isinstance(code, str) else None


class ZapClient:
    def __init__(
        self,
        base_url: str,
        api_key: SecretStr,
        timeout_seconds: float,
    ) -> None:
        self._key = api_key
        self._http = httpx.AsyncClient(
            base_url=base_url,
            timeout=timeout_seconds,
            # Neither a proxy of the environment nor a redirection may get the key.
            trust_env=False,
            follow_redirects=False,
        )

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        _type: type[BaseException] | None,
        _error: BaseException | None,
        _traceback: TracebackType | None,
    ) -> None:
        await self._http.aclose()

    async def ping(self) -> None:
        """Any answer will do: it proves that ZAP can be reached."""
        try:
            await self._request("GET", "/")
        except _ConnectionClosedError:
            raise ZapError(
                ZapCheckStatus.UNREACHABLE,
                "The server closed the connection. Check that the API of ZAP allows the address "
                "of this service.",
            ) from None

    async def version(self) -> str:
        try:
            return _Version.model_validate_json(await self._view("core", "version")).version
        except ValidationError:
            raise _unexpected("The server does not answer like ZAP.") from None

    async def requires_key(self) -> bool:
        """False when anyone who reaches ZAP can use it."""
        try:
            await self._view("core", "version", with_key=False)
        except ZapError as error:
            if error.status is ZapCheckStatus.AUTHENTICATION_FAILED:
                return True
            raise
        return False

    async def installed_add_ons(self) -> list[AddOn]:
        try:
            body = await self._view("autoupdate", "installedAddons")
            add_ons = _InstalledAddOns.model_validate_json(body).installed
        except ValidationError:
            raise _unexpected("The list of add-ons cannot be read.") from None
        return sorted(add_ons, key=lambda add_on: add_on.id)

    async def offered_add_ons(
        self, wanted: Collection[str], installed: Collection[str]
    ) -> list[AddOn]:
        """Those that ZAP can install, or replace by a newer version. It reads its marketplace
        on the internet the first time, and then keeps the answer until it restarts.
        """
        try:
            body = await self._view("autoupdate", "marketplaceAddons")
            known = _Marketplace.model_validate_json(body).add_ons
            body = await self._view("autoupdate", "updatedAddons")
            newer = {add_on.id for add_on in _Updates.model_validate_json(body).add_ons}
        except ValidationError:
            raise _unexpected("The marketplace of ZAP cannot be read.") from None
        if not known:
            raise _unexpected("ZAP could not read its marketplace.")
        return sorted(
            (
                add_on
                for add_on in known
                if add_on.id in wanted and (add_on.id in newer or add_on.id not in installed)
            ),
            key=lambda add_on: add_on.id,
        )

    async def installed_rules(self, rule_type: ZapRuleType) -> list[InstalledRule]:
        """Fails without any rule: ZAP is then missing an add-on, or still starting."""
        try:
            body = await self._view(_SCANNERS[rule_type], "scanners")
            return _InstalledRules.model_validate_json(body).scanners
        except ValidationError:
            raise _unexpected(f"The {rule_type.lower()} scan rules cannot be read.") from None

    async def policy_names(self) -> list[str]:
        try:
            body = await self._view("ascan", "scanPolicyNames")
            return sorted(set(_PolicyNames.model_validate_json(body).names))
        except ValidationError:
            raise _unexpected("The scan policies cannot be read.") from None

    async def policy_rules(self, policy: str) -> list[PolicyRule]:
        """Every installed active rule. ZAP leaves out the others a policy may name."""
        try:
            body = await self._view("ascan", "scanners", {"scanPolicyName": policy})
            return _PolicyRules.model_validate_json(body).scanners
        except ValidationError:
            raise _unexpected("The rules of a scan policy cannot be read.") from None

    async def _view(
        self,
        component: str,
        name: str,
        params: dict[str, str] | None = None,
        *,
        with_key: bool = True,
    ) -> bytes:
        headers = {_KEY_HEADER: self._key.get_secret_value()} if with_key else {}
        try:
            status, body = await self._request(
                "GET", f"/JSON/{component}/view/{name}/", headers=headers, params=params
            )
        except _ConnectionClosedError:
            raise _refused() from None
        # ZAP explains the refusal when "report permission errors" is on. A reverse
        # proxy in front of it uses the statuses.
        if status in {401, 403} or (status != 200 and _error_code(body) == "bad_api_key"):
            raise _refused()
        if status != 200:
            raise _unexpected(f"ZAP answered with the status {status}.")
        return body

    async def supports_file_transfer(self) -> bool:
        # ZAP 2.17 has no option view. It reports errors in the body of a 200.
        # A random filename lets us check the option without writing a file.
        body = await self.post(
            "/OTHER/core/other/fileDownload/", {"fileName": f"vunlera-{uuid4()}.zst"}
        )
        code = _error_code(body)
        if code == "bad_other":
            return False
        if code == "illegal_parameter":
            return True
        raise _unexpected("ZAP did not confirm file transfer.")

    async def post(
        self,
        path: str,
        fields: dict[str, str] | None = None,
        timeout_seconds: float | None = None,
    ) -> bytes:
        """Parameters go in the body: they hold credentials, and addresses are logged."""
        headers = {
            _KEY_HEADER: self._key.get_secret_value(),
            "Content-Type": "application/x-www-form-urlencoded",
        }
        options: dict[str, Any] = {"timeout": timeout_seconds} if timeout_seconds else {}
        try:
            status, body = await self._request(
                "POST", path, headers=headers, content=urlencode(fields or {}), **options
            )
        except _ConnectionClosedError:
            raise ZapError(ZapCheckStatus.UNREACHABLE, "ZAP closed the connection.") from None
        if status != 200:
            code = _error_code(body)
            if code == "bad_api_key":
                raise _refused()
            raise ZapCallError(code)
        return body

    async def _request(self, method: str, path: str, **options: Any) -> tuple[int, bytes]:
        try:
            async with self._http.stream(method, path, **options) as response:
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body += chunk
                    if len(body) > _MAX_RESPONSE_BYTES:
                        raise _unexpected("The answer is too large.")
                return response.status_code, bytes(body)
        except httpx.TimeoutException:
            raise ZapError(ZapCheckStatus.TIMEOUT, "ZAP did not answer in time.") from None
        except (httpx.RemoteProtocolError, httpx.ReadError):
            raise _ConnectionClosedError from None
        except httpx.HTTPError:
            raise ZapError(ZapCheckStatus.UNREACHABLE, "ZAP cannot be reached.") from None
