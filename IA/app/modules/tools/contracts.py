"""What a tool declares. Whatever it declares, `gateway.py` enforces it."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.responses import ApiModel


class ToolPermission(StrEnum):
    """Given to a workflow in its code. No model, skill or request can give one."""

    PROJECT_READ = "PROJECT_READ"
    FINDINGS_READ = "FINDINGS_READ"
    EVIDENCE_METADATA_READ = "EVIDENCE_METADATA_READ"


class DataClassification(StrEnum):
    """Of a result. Written to the logs, which never hold the result itself."""

    # Counts, which name nothing.
    INTERNAL = "INTERNAL"
    # Weaknesses and addresses of the application of a customer.
    CONFIDENTIAL = "CONFIDENTIAL"


class ToolModel(ApiModel):
    """Base of every input and output: no unknown field, and no value converted to fit."""

    model_config = ConfigDict(strict=True, from_attributes=True)


class Tool[I: ToolModel, O: ToolModel](BaseModel):
    """A read-only capability. Raise `version` with any change of its input or its output."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: Annotated[str, Field(pattern=r"^[a-z]+(\.[a-z]+)+$", max_length=60)]
    version: Annotated[int, Field(ge=1)]
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ]
    input: type[I]
    output: type[O]
    # In a read-only transaction, for this project: every query has to filter on it.
    run: Callable[[AsyncSession, UUID, I], Awaitable[O]]
    permission: ToolPermission
    classification: DataClassification
    timeout_seconds: Annotated[float, Field(gt=0, le=15)] = 5
    # Of the result, in JSON.
    max_output_bytes: Annotated[int, Field(ge=2, le=65_536)]

    @model_validator(mode="after")
    def _closed(self) -> Self:
        for model in (self.input, self.output):
            if (model.model_config.get("extra"), model.model_config.get("strict")) != (
                "forbid",
                True,
            ):
                raise ValueError(f"{model.__name__} must stay strict and refuse unknown fields")
        if "project_id" in self.input.model_fields:
            raise ValueError("the project comes from the run, never from an argument")
        return self


@dataclass(frozen=True, slots=True)
class ToolResult[O: ToolModel]:
    """Data that a tested application may have written, whoever returns it."""

    tool: str
    data: O

    def as_content(self) -> str:
        """For the content of a request to a model, never for its instructions.

        In ASCII, and without `<` or `>`: the text of a result cannot close its element, nor
        hide characters. It can still lie: a workflow never lets an answer of the model choose
        a tool, a finding or a permission.
        """
        told = json.dumps(self.data.model_dump(mode="json", by_alias=True))
        told = told.replace("<", "\\u003c").replace(">", "\\u003e")
        return f'<tool_result tool="{self.tool}">\n{told}\n</tool_result>'
