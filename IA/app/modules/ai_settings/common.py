"""Shared by the endpoints of this module."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.tables import AiModel, AiProvider
from app.core.exceptions import not_found


async def find_provider(session: AsyncSession, provider_id: UUID) -> AiProvider:
    provider = await session.get(AiProvider, provider_id, with_for_update=True)
    if provider is None:
        raise not_found("Provider")
    return provider


async def find_model(session: AsyncSession, model_id: UUID) -> AiModel:
    model = await session.get(AiModel, model_id)
    if model is None:
        raise not_found("Model")
    return model
