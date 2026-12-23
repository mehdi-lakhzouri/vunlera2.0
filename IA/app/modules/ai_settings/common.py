"""Shared by the endpoints of this module."""

from typing import ClassVar, Self
from uuid import UUID

from pydantic import model_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.tables import AiModel, AiProvider
from app.core.exceptions import conflict, not_found
from app.core.responses import ApiModel


class Patch(ApiModel):
    """Only the fields that were sent change. Null is refused unless listed here."""

    nullable: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def _refuse_null(self) -> Self:
        refused = [
            name
            for name in sorted(self.model_fields_set - self.nullable)
            if getattr(self, name) is None
        ]
        if refused:
            raise ValueError(f"cannot be null: {', '.join(refused)}")
        return self

    def apply_to(self, row: object, *, skip: frozenset[str] = frozenset()) -> None:
        for name in self.model_fields_set - skip:
            setattr(row, name, getattr(self, name))


async def save(session: AsyncSession, duplicate: str) -> None:
    """The unique constraints decide, so two parallel requests cannot both win."""
    try:
        await session.flush()
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise conflict(duplicate) from None
        raise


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
