"""Catalog of the models an administrator approved."""

from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Any, ClassVar
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field, StringConstraints
from pydantic.alias_generators import to_camel
from sqlalchemy import or_, select

from app.ai.enums import ModelType, ProviderType
from app.ai.providers import client
from app.ai.schemas.llm import Capabilities
from app.ai.tables import AiModel, AiModelProfile, AiProvider
from app.core.database import SessionDep, save
from app.core.exceptions import conflict, invalid
from app.core.responses import ApiModel, ApiResponse, Patch, Record, success
from app.modules.ai_settings.common import Identifier, Tokens, find_model, find_provider
from app.modules.ai_settings.ollama import find_local_model

router = APIRouter(prefix="/models", tags=["AI models"])

DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Description = Annotated[str, Field(max_length=500)]
Price = Annotated[Decimal, Field(ge=0, le=10_000, decimal_places=6)]


class ModelOut(Record):
    id: UUID
    provider_id: UUID
    model_identifier: str
    display_name: str
    description: str | None
    model_type: ModelType
    context_window: int
    max_output_tokens: int | None
    capabilities: Capabilities
    input_cost_per_million: float
    output_cost_per_million: float
    enabled: bool
    created_at: datetime
    updated_at: datetime


class _Specifications(ApiModel):
    """What a model can do and costs."""

    context_window: Tokens | None = None
    max_output_tokens: Tokens | None = None
    capabilities: Capabilities | None = None
    input_cost_per_million: Price | None = None
    output_cost_per_million: Price | None = None


class ModelCreate(_Specifications):
    """Specifications left out are read from LiteLLM's catalog, when it has the model."""

    id: UUID = Field(description="Chosen by backend-next, which audits it first.")
    provider_id: UUID
    model_identifier: Identifier
    display_name: DisplayName
    description: Description | None = None
    model_type: ModelType = ModelType.CHAT
    enabled: bool = True


class ModelPatch(_Specifications, Patch):
    """The provider, the identifier and the type make the model: they do not change."""

    nullable: ClassVar = frozenset({"description"})

    display_name: DisplayName | None = None
    description: Description | None = None
    enabled: bool | None = None


def _from_catalog(info: dict[str, Any]) -> dict[str, Any]:
    def per_million(name: str) -> Decimal:
        return round(Decimal(str(info.get(name) or 0)) * 1_000_000, 6)

    return {
        "context_window": info.get("max_input_tokens"),
        "max_output_tokens": info.get("max_output_tokens"),
        "capabilities": Capabilities(
            structured_outputs=bool(info.get("supports_response_schema")),
            tool_calling=bool(info.get("supports_function_calling")),
            vision=bool(info.get("supports_vision")),
            reasoning=bool(info.get("supports_reasoning")),
        ),
        "input_cost_per_million": per_million("input_cost_per_token"),
        "output_cost_per_million": per_million("output_cost_per_token"),
    }


async def _specify(body: ModelCreate, provider: AiProvider) -> dict[str, Any]:
    """What was sent, completed by the catalog. Nothing is guessed."""
    info = await client.known_model(provider.provider_type, body.model_identifier)
    if info and (info.get("mode") == "embedding") is not (body.model_type is ModelType.EMBEDDING):
        raise invalid("modelType", f"this model is of type {info.get('mode')}")
    values = _from_catalog(info) if info else {}
    values |= {n: v for n in _Specifications.model_fields if (v := getattr(body, n)) is not None}
    values.setdefault("capabilities", Capabilities())
    if body.model_type is ModelType.EMBEDDING:
        values |= {"max_output_tokens": None, "output_cost_per_million": Decimal(0)}
    for name in _Specifications.model_fields:
        optional = name == "max_output_tokens" and body.model_type is ModelType.EMBEDDING
        if values.get(name) is None and not optional:
            raise invalid(to_camel(name), "is required: LiteLLM does not know it for this model")
    return values


@router.get("", summary="Every registered model.")
async def list_models(session: SessionDep) -> ApiResponse[list[ModelOut]]:
    rows = await session.scalars(
        select(AiModel)
        .where(AiModel.deleted_at.is_(None))
        .order_by(AiModel.display_name, AiModel.id)
    )
    return success([ModelOut.model_validate(row) for row in rows])


@router.post("", status_code=201, summary="Register a model of a provider.")
async def create_model(body: ModelCreate, session: SessionDep) -> ApiResponse[ModelOut]:
    provider = await find_provider(session, body.provider_id)
    if provider.provider_type is ProviderType.OLLAMA and provider.base_url:
        await find_local_model(provider.base_url.removesuffix("/v1"), body.model_identifier)
    values = await _specify(body, provider)
    model = AiModel(
        id=body.id,
        provider_id=provider.id,
        model_identifier=body.model_identifier,
        display_name=body.display_name,
        description=body.description,
        model_type=body.model_type,
        enabled=body.enabled,
        **values | {"capabilities": values["capabilities"].model_dump()},
    )
    session.add(model)
    await save(session, "This model is already registered.")
    return success(ModelOut.model_validate(model))


@router.patch("/{model_id}", summary="Change the specifications, or enable and disable.")
async def update_model(
    model_id: UUID, body: ModelPatch, session: SessionDep
) -> ApiResponse[ModelOut]:
    model = await find_model(session, model_id)
    if body.max_output_tokens is not None and model.model_type is ModelType.EMBEDDING:
        raise invalid("maxOutputTokens", "does not apply to an embedding model")
    body.apply_to(model, skip=frozenset({"capabilities"}))
    if body.capabilities is not None:
        model.capabilities = body.capabilities.model_dump()
    await session.flush()
    return success(ModelOut.model_validate(model))


@router.delete("/{model_id}", summary="Delete a model that no profile uses.")
async def delete_model(model_id: UUID, session: SessionDep) -> ApiResponse[ModelOut]:
    model = await find_model(session, model_id)
    profiles = await session.scalars(
        select(AiModelProfile.name)
        .where(
            or_(
                AiModelProfile.primary_model_id == model.id,
                AiModelProfile.fallback_model_id == model.id,
            )
        )
        .order_by(AiModelProfile.name)
    )
    if names := ", ".join(profiles):
        raise conflict(f"Used by these profiles: {names}. Choose another model there first.")
    model.enabled = False
    model.deleted_at = datetime.now(UTC)
    await session.flush()
    return success(ModelOut.model_validate(model))
