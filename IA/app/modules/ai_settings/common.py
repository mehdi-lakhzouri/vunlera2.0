"""Shared by the endpoints of this module."""

from http import HTTPStatus
from typing import ClassVar, Self
from uuid import UUID

from fastapi import Depends
from pydantic import ConfigDict, model_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.credentials import CredentialCipher
from app.ai.tables import AiModel, AiProvider
from app.core.exceptions import AppError, ErrorCode
from app.core.resources import ResourcesDep
from app.core.responses import ApiModel


class Record(ApiModel):
    """A response read from a table row."""

    model_config = ConfigDict(from_attributes=True)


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


def not_found(what: str) -> AppError:
    return AppError(ErrorCode.NOT_FOUND, f"{what} not found.", HTTPStatus.NOT_FOUND)


def conflict(message: str) -> AppError:
    return AppError(ErrorCode.CONFLICT, message, HTTPStatus.CONFLICT)


def invalid(field: str, message: str) -> AppError:
    """Same shape as a validation error, for a rule that needs the database."""
    return AppError(
        ErrorCode.VALIDATION_ERROR,
        "Request validation failed.",
        details=[{"field": field, "messages": [message]}],
    )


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


def get_cipher(resources: ResourcesDep) -> CredentialCipher:
    return CredentialCipher(resources.settings.credential_encryption_key)


CipherDep = Depends(get_cipher)
