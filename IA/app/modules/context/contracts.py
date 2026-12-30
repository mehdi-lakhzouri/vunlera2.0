"""What a workflow hands over. `builder.py` turns it into the messages of a request.

The instructions are the task, a skill, and the rules of the builder. All of them are text of the
repository. Everything else is a `Block`, and a block is never an instruction.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import StrEnum

from app.modules.skills.schemas import SkillRef

_NAME = re.compile(r"[a-z][a-z0-9._-]{0,59}|")
# Three words at most.
_LABEL = re.compile(r"[\w.-]{1,30}(?: [\w.-]{1,30}){0,2}|", re.ASCII)


class DataClassification(StrEnum):
    """Decides which models may read a block. Written to the logs, which never hold its content."""

    # Counts and samples, which name nothing.
    INTERNAL = "INTERNAL"
    # Weaknesses and addresses of the application of a customer.
    CONFIDENTIAL = "CONFIDENTIAL"


class BlockKind(StrEnum):
    """The element that holds a block. None of them is trusted, whoever wrote it."""

    DOCUMENT = "document"
    # What a person answered to a question of the workflow.
    CLARIFICATION = "clarification"
    # Of a tool, or of an MCP server.
    TOOL_RESULT = "tool_result"
    # Of an earlier run.
    MEMORY = "memory"


@dataclass(frozen=True, slots=True)
class Block:
    """One piece of data, whole or absent: never cut. `repr` does not show the content."""

    kind: BlockKind
    # A text, or the JSON values of a result.
    content: str | Mapping[str, object] = field(repr=False)
    classification: DataClassification
    # Chosen by the code: it is told to the model as it is.
    name: str = ""
    # Where it comes from, for the logs. The model does not read them.
    version: str | None = None
    sha256: str | None = None
    # When the room is short, what is not required goes, starting with the lowest priority.
    required: bool = True
    priority: int = 0
    # How the task speaks of it, when it is not by its name.
    label: str = ""

    def __post_init__(self) -> None:
        # It may be told in the instructions: it cannot hold a sentence.
        if not (_NAME.fullmatch(self.name) and _LABEL.fullmatch(self.label)):
            raise ValueError("The name of a block is a short identifier")


@dataclass(frozen=True, slots=True)
class Context:
    """All that one question to a model needs."""

    # Text of the code. Never build it from data.
    task: str
    blocks: tuple[Block, ...]
    skill: SkillRef | None = None

    @property
    def is_confidential(self) -> bool:
        return any(block.classification is not DataClassification.INTERNAL for block in self.blocks)
