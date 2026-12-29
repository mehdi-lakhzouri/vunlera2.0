"""Providers and their API keys. A key enters here and never leaves."""

from datetime import UTC, datetime
from typing import Annotated, ClassVar
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, SecretStr, StringConstraints
from sqlalchemy import select

from app.ai.enums import ProviderStatus, ProviderType
from app.ai.errors import LlmError, LlmErrorCode
from app.ai.service import LlmService, Origin
from app.ai.tables import AiProvider
from app.core.config import Settings
from app.core.credentials import CipherDep
from app.core.database import SessionDep, save
from app.core.exceptions import conflict, invalid, not_found
from app.core.resources import ResourcesDep
from app.core.responses import ApiModel, ApiResponse, Patch, Record, success
from app.core.security import CallerDep
from app.modules.ai_settings.common import find_model, find_provider
from app.modules.ai_settings.ollama_address import ollama_origin

router = APIRouter(prefix="/providers", tags=["AI providers"])

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
ApiKey = Annotated[SecretStr, Field(min_length=8, max_length=500)]
BaseUrl = Annotated[str, Field(max_length=500, description="Replaces the provider's own address.")]

_DUPLICATE = "Another provider has this name."
# The failure is Vunlera's own: it says nothing about the provider.
_NOT_A_RESULT = frozenset(
    {
        LlmErrorCode.AI_DISABLED,
        LlmErrorCode.TOO_MANY_TOKENS,
        LlmErrorCode.BUDGET_EXCEEDED,
        LlmErrorCode.TOO_MANY_REQUESTS,
        LlmErrorCode.TOO_MANY_CONCURRENT_REQUESTS,
    }
)


class ProviderOut(Record):
    id: UUID
    name: str
    provider_type: ProviderType
    base_url: str | None
    enabled: bool
    status: ProviderStatus
    last_tested_at: datetime | None
    last_error: str | None
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime


class ProviderCreate(ApiModel):
    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    name: Name
    provider_type: ProviderType
    api_key: ApiKey
    base_url: BaseUrl | None = None
    enabled: bool = True


class ProviderPatch(Patch):
    nullable: ClassVar = frozenset({"base_url"})

    name: Name | None = None
    api_key: ApiKey | None = None
    base_url: BaseUrl | None = None
    enabled: bool | None = None


class ProviderTest(ApiModel):
    model_id: UUID = Field(description="The model that answers the test.")


class ProviderTestResult(ApiModel):
    connected: bool
    latency_ms: int | None = None
    error_code: LlmErrorCode | None = None
    message: str | None = None


def _check_base_url(value: str | None, settings: Settings) -> str | None:
    """The API key is sent to this address, so only an encrypted one will do."""
    if value is None:
        return None
    try:
        parts = urlsplit(value)
    except ValueError:
        raise invalid("baseUrl", "is not an address") from None
    local = parts.hostname in {"localhost", "127.0.0.1"} and not settings.is_production
    if parts.scheme != "https" and not (parts.scheme == "http" and local):
        raise invalid("baseUrl", "must start with https://")
    if not parts.hostname or parts.username or parts.password or parts.query or parts.fragment:
        raise invalid("baseUrl", "must be an address without credentials, query or fragment")
    return value.rstrip("/")


@router.get("", summary="Every provider, without its API key.")
async def list_providers(session: SessionDep) -> ApiResponse[list[ProviderOut]]:
    rows = await session.scalars(select(AiProvider).order_by(AiProvider.name))
    return success([ProviderOut.model_validate(row) for row in rows])


@router.post("", status_code=201, summary="Register a provider.")
async def create_provider(
    body: ProviderCreate,
    session: SessionDep,
    caller: CallerDep,
    resources: ResourcesDep,
    cipher: CipherDep,
) -> ApiResponse[ProviderOut]:
    if body.provider_type is ProviderType.OLLAMA:
        raise invalid("providerType", "Use the Ollama setup to register a local model.")
    provider = AiProvider(
        id=body.id,
        name=body.name,
        provider_type=body.provider_type,
        base_url=_check_base_url(body.base_url, resources.settings),
        credential_ciphertext=cipher.encrypt(body.api_key),
        enabled=body.enabled,
        created_by=caller.actor_id,
        updated_by=caller.actor_id,
    )
    session.add(provider)
    await save(session, _DUPLICATE)
    return success(ProviderOut.model_validate(provider))


@router.patch("/{provider_id}", summary="Rename, enable, disable, or replace the API key.")
async def update_provider(
    provider_id: UUID,
    body: ProviderPatch,
    session: SessionDep,
    caller: CallerDep,
    resources: ResourcesDep,
    cipher: CipherDep,
) -> ApiResponse[ProviderOut]:
    provider = await find_provider(session, provider_id)
    local = provider.provider_type is ProviderType.OLLAMA
    if local and body.api_key is not None:
        raise invalid("apiKey", "Local Ollama does not use an API key.")
    if "base_url" in body.model_fields_set:
        if local:
            origin = ollama_origin(body.base_url or "", resources.settings, field="baseUrl")
            base_url = f"{origin}/v1"
        else:
            base_url = _check_base_url(body.base_url, resources.settings)
        if not local and base_url != provider.base_url and body.api_key is None:
            # Otherwise the stored key could be sent to an address of one's choice.
            raise invalid("apiKey", "must be entered again when the address changes")
        if base_url != provider.base_url:
            provider.status = ProviderStatus.UNTESTED
            provider.last_tested_at = provider.last_error = None
        provider.base_url = base_url
    if body.api_key is not None:
        provider.credential_ciphertext = cipher.encrypt(body.api_key)
        provider.status = ProviderStatus.UNTESTED
        provider.last_tested_at = provider.last_error = None
    body.apply_to(provider, skip=frozenset({"api_key", "base_url"}))
    provider.updated_by = caller.actor_id
    await save(session, _DUPLICATE)
    return success(ProviderOut.model_validate(provider))


@router.post("/{provider_id}/test", summary="Send a tiny real request to a model.")
async def test_provider(
    provider_id: UUID,
    body: ProviderTest,
    caller: CallerDep,
    resources: ResourcesDep,
    cipher: CipherDep,
) -> ApiResponse[ProviderTestResult]:
    """Not one transaction: none stays open while the provider answers."""
    database = resources.database
    async with database.sessions() as session:
        model = await find_model(session, body.model_id)
    if model.provider_id != provider_id:
        raise not_found("Model")

    try:
        latency = await LlmService(database, cipher).test_model(
            model, Origin(user_id=caller.actor_id)
        )
        result = ProviderTestResult(connected=True, latency_ms=latency)
    except LlmError as error:
        if error.code in _NOT_A_RESULT:
            raise conflict(error.message) from None
        result = ProviderTestResult(connected=False, error_code=error.code, message=error.message)

    async with database.sessions.begin() as session:
        provider = await find_provider(session, provider_id)
        # The key may have been replaced during the test.
        if (
            provider.credential_ciphertext == model.provider.credential_ciphertext
            and provider.base_url == model.provider.base_url
        ):
            provider.status = (
                ProviderStatus.CONNECTED if result.connected else ProviderStatus.FAILED
            )
            provider.last_tested_at = datetime.now(UTC)
            provider.last_error = result.error_code
    return success(result)
