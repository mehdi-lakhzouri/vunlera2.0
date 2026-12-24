from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import Field, SecretStr, field_validator

from app.core.responses import ApiModel, Record
from app.integrations.zap.capabilities import detect
from app.integrations.zap.enums import ZapCapabilityName, ZapCheckStatus, ZapStatus
from app.integrations.zap.tables import MAX_TIMEOUT_SECONDS, ZapSettings

ApiKey = Annotated[SecretStr, Field(min_length=8, max_length=200)]

_AUTHENTICATED = {ZapCheckStatus.CONNECTED, ZapCheckStatus.DEGRADED}


def _printable(key: SecretStr | None) -> SecretStr | None:
    """It travels in an HTTP header."""
    if key and not all("!" <= character <= "~" for character in key.get_secret_value()):
        raise ValueError("must only hold printable ASCII characters, without spaces")
    return key


def status_of(row: ZapSettings | None) -> ZapStatus | None:
    if row is None:
        return ZapStatus.NOT_CONFIGURED
    if not row.enabled:
        return ZapStatus.DISABLED
    return ZapStatus(row.last_status) if row.last_status else None


def _version_is_stale(row: ZapSettings) -> bool:
    current = row.enabled and row.last_status in _AUTHENTICATED
    return row.version is not None and not current


def _inventory_is_stale(row: ZapSettings) -> bool:
    current = row.enabled and row.inventory_at == row.last_checked_at
    return row.inventory_at is not None and not current


class ZapSettingsIn(ApiModel):
    base_url: str = Field(
        max_length=300, description="The ZAP origin. HTTPS is required in production."
    )
    api_key: ApiKey | None = Field(
        default=None, description="Required the first time and with a new address."
    )
    timeout_seconds: int = Field(default=5, ge=1, le=MAX_TIMEOUT_SECONDS)
    enabled: bool = True

    _check_key = field_validator("api_key")(_printable)


class ZapApiKeyIn(ApiModel):
    api_key: ApiKey

    _check_key = field_validator("api_key")(_printable)


class ZapSettingsOut(Record):
    """Never the API key, not even a part of it."""

    configured: bool
    base_url: str | None = None
    timeout_seconds: int | None = None
    enabled: bool = False
    created_by: UUID | None = None
    updated_by: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        if row is None:
            return cls(configured=False)
        return cls(
            configured=True,
            base_url=row.base_url,
            timeout_seconds=row.timeout_seconds,
            enabled=row.enabled,
            created_by=row.created_by,
            updated_by=row.updated_by,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )


class ZapStatusOut(ApiModel):
    status: ZapStatus | None = Field(
        description="Of the last check. Null: not checked since the settings changed."
    )
    message: str | None = None
    version: str | None = None
    latency_ms: int | None = None
    api_key_required: bool | None = Field(
        default=None, description="False: ZAP also obeys callers without a key."
    )
    last_checked_at: datetime | None = None
    last_success_at: datetime | None = None
    last_failure_at: datetime | None = None
    stale: bool = Field(
        default=False, description="The version or the add-ons come from an earlier check."
    )

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        if row is None:
            return cls(status=ZapStatus.NOT_CONFIGURED)
        return cls(
            status=status_of(row),
            message=row.last_message if row.enabled else None,
            version=row.version,
            latency_ms=row.latency_ms,
            api_key_required=row.api_key_required,
            last_checked_at=row.last_checked_at,
            last_success_at=row.last_success_at,
            last_failure_at=row.last_failure_at,
            stale=_version_is_stale(row) or _inventory_is_stale(row),
        )


class ZapVersionOut(ApiModel):
    version: str | None = None
    retrieved_at: datetime | None = None
    stale: bool = False

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        if row is None or row.version is None:
            return cls()
        return cls(
            version=row.version, retrieved_at=row.last_success_at, stale=_version_is_stale(row)
        )


class ZapAddOnOut(ApiModel):
    id: str
    name: str
    version: str
    status: str = Field(description="Maturity: release, beta or alpha.")


class ZapAddOnsOut(ApiModel):
    status: ZapStatus | None
    add_ons: list[ZapAddOnOut]
    retrieved_at: datetime | None
    stale: bool = Field(description="The last check could not refresh the list.")

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        return cls(
            status=status_of(row),
            add_ons=[ZapAddOnOut(**add_on) for add_on in (row and row.add_ons) or []],
            retrieved_at=row.inventory_at if row else None,
            stale=row is not None and _inventory_is_stale(row),
        )


class ZapCapabilityOut(Record):
    name: ZapCapabilityName
    available: bool
    missing_add_ons: list[str]


class ZapCapabilitiesOut(ApiModel):
    status: ZapStatus | None
    capabilities: list[ZapCapabilityOut] = Field(description="Empty until the add-ons are known.")
    retrieved_at: datetime | None
    stale: bool

    @classmethod
    def of(cls, row: ZapSettings | None) -> Self:
        known = row.add_ons if row else None
        found = [] if known is None else detect(add_on["id"] for add_on in known)
        return cls(
            status=status_of(row),
            capabilities=[ZapCapabilityOut.model_validate(capability) for capability in found],
            retrieved_at=row.inventory_at if row else None,
            stale=row is not None and _inventory_is_stale(row),
        )
