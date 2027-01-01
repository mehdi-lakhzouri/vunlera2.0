"""What a tool declares. Whatever it declares, `gateway.py` enforces it."""

from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.service import LlmService, Origin
from app.core.resources import Resources
from app.core.responses import ApiModel
from app.modules.context.builder import render
from app.modules.context.contracts import Block, BlockKind, DataClassification


class ToolPermission(StrEnum):
    """Given to a workflow in its code. No model, skill or request can give one."""

    PROJECT_READ = "PROJECT_READ"
    FINDINGS_READ = "FINDINGS_READ"
    EVIDENCE_METADATA_READ = "EVIDENCE_METADATA_READ"
    # What the scanner quoted, and extracts of the requests and of the answers.
    EVIDENCE_READ = "EVIDENCE_READ"
    MEMORY_READ = "MEMORY_READ"
    KNOWLEDGE_READ = "KNOWLEDGE_READ"


class ToolModel(ApiModel):
    """Base of every input and output: no unknown field, and no value converted to fit."""

    model_config = ConfigDict(strict=True, from_attributes=True)


@dataclass(frozen=True, slots=True)
class Services:
    """What a tool may ask outside the database of the project."""

    resources: Resources
    llm: LlmService
    # For the usage log.
    origin: Origin


type Run[I: ToolModel, O: ToolModel] = Callable[[AsyncSession, UUID, I], Awaitable[O]]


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
    run: Run[I, O]
    # Asks another service first, while no transaction is open, and returns what to run instead.
    prepare: Callable[[Services, I], Awaitable[Run[I, O]]] | None = None
    permission: ToolPermission
    classification: DataClassification
    timeout_seconds: Annotated[float, Field(gt=0, le=15)] = 5
    # The addresses of the public documents that a result quotes, for the trace.
    sources: Callable[[O], Sequence[str]] | None = None
    # Of the result, in JSON.
    max_output_bytes: Annotated[int, Field(ge=2, le=262_144)]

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
    # The strictest one, unless the gateway knows better.
    classification: DataClassification = DataClassification.CONFIDENTIAL
    version: str | None = None
    # Of a document, as its server sent it.
    sha256: str | None = field(default=None, repr=False)

    def as_block(self, *, required: bool = True, priority: int = 0) -> Block:
        """For the context of a question to a model."""
        return Block(
            BlockKind.TOOL_RESULT,
            self.data.model_dump(mode="json", by_alias=True),
            self.classification,
            self.tool,
            self.version,
            self.sha256,
            required,
            priority,
        )

    def as_content(self) -> str:
        """What the model reads of it.

        In ASCII, and without `<` or `>`: the text of a result cannot close its element, nor
        hide characters. It can still lie: a workflow never lets an answer of the model choose
        a tool, a finding or a permission.
        """
        return render(self.as_block())
