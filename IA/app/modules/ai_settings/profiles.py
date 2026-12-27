"""Which model answers for each profile, and with which settings."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import select

from app.ai.enums import ModelType, ProfileName, ThinkingMode
from app.ai.providers import client
from app.ai.providers.thinking import thinking_problem
from app.ai.tables import AiModel, AiModelProfile
from app.core.database import SessionDep, save
from app.core.exceptions import conflict, invalid
from app.core.responses import ApiModel, ApiResponse, Record, success
from app.modules.ai_settings.common import find_model

router = APIRouter(prefix="/profiles", tags=["AI profiles"])

_CHANGED = "The profile was changed by someone else: reload it."


class ProfileOut(Record):
    id: UUID
    name: ProfileName
    description: str | None
    primary_model_id: UUID
    fallback_model_id: UUID | None
    temperature: float | None
    max_output_tokens: int | None
    thinking_mode: ThinkingMode
    timeout_seconds: int
    max_retries: int
    enabled: bool
    version: int
    created_at: datetime
    updated_at: datetime


class ProfileSettings(ApiModel):
    description: Annotated[str, Field(max_length=500)] | None = None
    primary_model_id: UUID
    fallback_model_id: UUID | None = None
    temperature: Annotated[float, Field(ge=0, le=2)] | None = None
    max_output_tokens: Annotated[int, Field(ge=1)] | None = None
    thinking_mode: ThinkingMode = Field(
        default=ThinkingMode.DEFAULT,
        description="DEFAULT leaves it to the provider. ENABLED asks for a medium effort."
        " Refused when a model of the profile cannot follow it.",
    )
    timeout_seconds: int = Field(default=60, ge=1, le=300)
    max_retries: int = Field(default=2, ge=0, le=5)
    enabled: bool = True


class ProfilePut(ProfileSettings):
    version: int = Field(ge=0, description="The version that was read; 0 for a new profile.")


async def _check_model(
    field: str, model: AiModel, name: ProfileName, settings: ProfileSettings
) -> None:
    if model.model_type is not name.model_type:
        raise invalid(field, f"the {name} profile needs a model of type {name.model_type}")
    if settings.max_output_tokens and settings.max_output_tokens > (model.max_output_tokens or 0):
        raise invalid("maxOutputTokens", f"{model.display_name} allows {model.max_output_tokens}")
    if problem := await thinking_problem(
        model,
        settings.thinking_mode,
        max_output_tokens=settings.max_output_tokens,
        temperature=settings.temperature,
    ):
        raise invalid("thinkingMode", f"{model.display_name}: {problem}")
    if settings.temperature is not None and not await client.supports_temperature(
        model.provider.provider_type,
        model.model_identifier,
        settings.temperature,
        settings.thinking_mode,
    ):
        raise invalid("temperature", f"{model.display_name} does not accept this value")


async def _check_settings(
    session: SessionDep, name: ProfileName, settings: ProfileSettings
) -> None:
    if name.model_type is ModelType.CHAT and settings.max_output_tokens is None:
        raise invalid("maxOutputTokens", "is required")
    if name.model_type is ModelType.EMBEDDING and (
        settings.max_output_tokens is not None or settings.temperature is not None
    ):
        raise invalid("maxOutputTokens", "and temperature do not apply to embeddings")
    if (
        name.model_type is ModelType.EMBEDDING
        and settings.thinking_mode is not ThinkingMode.DEFAULT
    ):
        raise invalid("thinkingMode", "does not apply to embeddings")
    if settings.fallback_model_id == settings.primary_model_id:
        raise invalid("fallbackModelId", "must be another model")
    primary = await find_model(session, settings.primary_model_id)
    await _check_model("primaryModelId", primary, name, settings)
    if settings.fallback_model_id:
        if name.model_type is ModelType.EMBEDDING:
            # Vectors of two models cannot be compared: the search would be wrong.
            raise invalid("fallbackModelId", "embeddings cannot change model")
        fallback = await find_model(session, settings.fallback_model_id)
        await _check_model("fallbackModelId", fallback, name, settings)


@router.get("", summary="The profiles configured so far.")
async def list_profiles(session: SessionDep) -> ApiResponse[list[ProfileOut]]:
    rows = await session.scalars(select(AiModelProfile).order_by(AiModelProfile.name))
    return success([ProfileOut.model_validate(row) for row in rows])


@router.put("/{name}", summary="Configure a profile. Every change is a new version.")
async def put_profile(
    name: ProfileName, body: ProfilePut, session: SessionDep
) -> ApiResponse[ProfileOut]:
    await _check_settings(session, name, body)
    profile = await session.scalar(
        select(AiModelProfile).where(AiModelProfile.name == name).with_for_update()
    )
    if body.version != (profile.version if profile else 0):
        raise conflict(_CHANGED)
    if profile is None:
        profile = AiModelProfile(name=name)
        session.add(profile)
    for field in ProfileSettings.model_fields:
        setattr(profile, field, getattr(body, field))
    profile.version = body.version + 1
    await save(session, _CHANGED)
    return success(ProfileOut.model_validate(profile))
