"""What a span may tell. Another field is refused: a trace never quotes a content.

No prompt, answer, reasoning, finding, evidence, memory, address of a target, argument of a tool or
message of an error has a place here. Names, versions, sizes, counts and codes do.
"""

import json
from collections.abc import Mapping
from typing import Annotated, Any, cast

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.ai.enums import ProfileName
from app.core.logging import get_logger
from app.modules.context.contracts import BlockKind, DataClassification
from app.modules.tracing.enums import SpanKind

logger = get_logger(__name__)

# As PostgreSQL writes them.
MAX_DETAILS_BYTES = 2_048

Identifier = Annotated[str, Field(pattern=r"^[A-Za-z_][\w.-]{0,99}$")]
Sha256 = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
Count = Annotated[int, Field(ge=0)]
# Of an enum of the code: it cannot hold a sentence.
Code = Annotated[str, Field(pattern=r"^[A-Z][A-Z0-9_]{0,59}$")]
# Of a public document of the knowledge base, never of a target.
PublicUrl = Annotated[str, Field(pattern=r"^https://[!-~]{1,300}$")]


class Details(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class StepDetails(Details):
    """Of an agent: what it decided there, and why it stopped. The other steps tell nothing."""

    iteration: Count | None = None
    decision: Code | None = None
    # What it asked to read.
    source: Code | None = None
    # Why the code refused the decision.
    refused: Code | None = None
    verdict: Code | None = None
    termination: Code | None = None
    # Used by the run so far.
    calls: Count | None = None
    tokens: Count | None = None


class SkillDetails(Details):
    version: Annotated[str, Field(max_length=64)]
    # The one that the run started with. The file has it too, or the skill is refused.
    sha256: Sha256


class ToolDetails(Details):
    version: Count
    classification: DataClassification
    output_bytes: Count | None = None
    results: Count | None = None
    sources: list[PublicUrl] = []


class DocumentDetails(Details):
    classification: DataClassification
    # Whether its fingerprint is written in the code.
    fixed: bool
    sha256: Sha256 | None = None
    document_bytes: Count | None = None


class BlockDetails(Details):
    kind: BlockKind
    name: Identifier | None
    classification: DataClassification
    input_tokens: Count
    # False: there was no room for it.
    kept: bool


class ContextDetails(Details):
    max_tokens: int
    # Estimates, on the high side.
    input_tokens: int
    duplicates: Count
    # Of the messages: the same context gives the same one.
    sha256: Sha256
    blocks: list[BlockDetails]


class ModelDetails(Details):
    profile: ProfileName
    answer_format: Identifier
    local_only: bool


class ReviewDetails(Details):
    # Before the answer. None: the question.
    waited_seconds: Count | None = None


_DETAILS: dict[SpanKind, type[Details]] = {
    SpanKind.STEP: StepDetails,
    SpanKind.SKILL: SkillDetails,
    SpanKind.TOOL: ToolDetails,
    SpanKind.DOCUMENT: DocumentDetails,
    SpanKind.CONTEXT: ContextDetails,
    SpanKind.MODEL: ModelDetails,
    SpanKind.REVIEW: ReviewDetails,
}


def stored(kind: SpanKind, values: Mapping[str, object]) -> tuple[dict[str, Any], bool]:
    """Its JSON values, and whether something is missing: a long list loses its end.

    What the contract refuses is not written at all. It never fails: the run matters more.
    """
    try:
        details = _DETAILS[kind].model_validate(dict(values))
    except ValidationError as error:
        # Where, never the value.
        wrong = [str(item["loc"][0]) for item in error.errors(include_input=False)]
        logger.error("Details refused", event_type="agent.details_refused", kind=kind, wrong=wrong)
        return {}, True
    told = details.model_dump(mode="json", exclude_none=True)
    lists = [cast("list[object]", value) for value in told.values() if isinstance(value, list)]
    truncated = False
    while len(json.dumps(told)) > MAX_DETAILS_BYTES:
        truncated = True
        longest = max(lists, key=len, default=None)
        if not longest:
            return {}, True
        longest.pop()
    return told, truncated
