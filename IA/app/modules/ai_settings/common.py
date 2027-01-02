"""Shared by the endpoints of this module."""

from typing import Annotated
from uuid import UUID

from pydantic import Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.tables import AiModel, AiProvider
from app.core.exceptions import not_found

Identifier = Annotated[str, Field(pattern=r"^[\w][\w.:/@-]{0,159}$", examples=["gpt-5-mini"])]
Tokens = Annotated[int, Field(ge=1, le=100_000_000)]


async def find_provider(session: AsyncSession, provider_id: UUID) -> AiProvider:
    provider = await session.get(AiProvider, provider_id, with_for_update=True)
    if provider is None:
        raise not_found("Provider")
    return provider


async def find_model(session: AsyncSession, model_id: UUID) -> AiModel:
    """Locked, so that no profile takes a model while it is being deleted."""
    model = await session.get(AiModel, model_id, with_for_update=True)
    if model is None or model.deleted_at is not None:
        raise not_found("Model")
    return model
