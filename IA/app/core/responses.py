"""The `{ data, meta, error }` envelope of every JSON response."""

from datetime import UTC, datetime
from typing import Any, ClassVar, Self

from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from app.core.context import get_context, new_context


class ApiModel(BaseModel):
    """Base of every schema: snake_case in Python, camelCase on the wire."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        frozen=True,
        # A response always holds every field, also those with a default.
        json_schema_serialization_defaults_required=True,
    )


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


def _request_id() -> str:
    return (get_context() or new_context()).request_id


def _timestamp() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class ResponseMeta(ApiModel):
    request_id: str = Field(default_factory=_request_id)
    timestamp: str = Field(default_factory=_timestamp)


class CountOut(ApiModel):
    count: int


class ApiErrorBody(ApiModel):
    code: str = Field(examples=["VALIDATION_ERROR"])
    message: str
    details: Any = None


class ApiResponse[T](ApiModel):
    """Exactly one of `data` and `error` is meaningful."""

    data: T | None = None
    meta: ResponseMeta = Field(default_factory=ResponseMeta)
    error: ApiErrorBody | None = None


def success[T](data: T) -> ApiResponse[T]:
    return ApiResponse(data=data)


def error_response(
    status: int,
    code: str,
    message: str,
    details: Any = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = ApiResponse[None](error=ApiErrorBody(code=code, message=message, details=details))
    return JSONResponse(body.model_dump(mode="json", by_alias=True), int(status), headers)
