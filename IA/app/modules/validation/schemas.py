"""What the model answers, what the graph remembers, and what is proposed."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.core.responses import ApiModel, Record
from app.modules.agent_harness.enums import RunStatus
from app.modules.skills.schemas import SkillRef
from app.modules.validation.enums import (
    Category,
    Limitation,
    NextStep,
    Problem,
    ReferenceKind,
    ReviewStatus,
    Source,
    Termination,
    Verdict,
)

MAX_JUSTIFICATION = 1_000
MAX_OPEN_QUESTIONS = 5
MAX_OPEN_QUESTION = 200
MAX_COMMENT = 400


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Decision(_Strict):
    """An answer of the model. The observations come before the decision that they lead to."""

    assessment: str = Field(
        description="What the evidence shows so far, in one to three full sentences. Facts only."
    )
    open_questions: list[str] = Field(
        description="What you do not know, and what would settle the verdict. Short, or empty."
    )
    decision: NextStep
    # One of those that `prompts.answer_for` offers. A provider may not enforce it.
    source: str | None = Field(description="For CONTINUE: what to read next. Otherwise null.")
    verdict: Verdict | None = Field(description="For COMPLETE. Otherwise null.")
    supporting: list[str] = Field(description="Evidence that shows the verdict, such as E1.")
    contradicting: list[str] = Field(description="Evidence that speaks against the verdict.")
    knowledge: list[str] = Field(description="Rule or extracts that were useful, such as R1, K1.")


class Consultation(_Strict):
    """Something that was read, or that is going to be. Never its content."""

    source: Source
    # The evidence whose exchange it is.
    reference: str | None = None
    found: int = 0
    # Of what exists: the agent does not read everything.
    total: int = 0
    failed: bool = False

    @property
    def label(self) -> str:
        """What the model reads and writes, such as RULE or EXCHANGE of E1."""
        return f"{self.source} of {self.reference}" if self.reference else self.source.value


class Reference(_Strict):
    """What a short name such as E1 stands for. The model never sees the identifier."""

    kind: ReferenceKind
    id: str
    # Of a public document.
    title: str | None = None
    url: str | None = None
    # Of an evidence.
    # The scanner quoted the application.
    quoted: bool = False
    has_exchange: bool = False
    exchange_read: bool = False
    # All the headers of the answer were read, as they were collected.
    headers_whole: bool = False
    # The stored answer holds what the scanner quoted.
    quote_found: bool = False


class EvidenceReference(ApiModel):
    alert_id: UUID
    exchange_read: bool


class KnowledgeReference(ApiModel):
    kind: ReferenceKind
    title: str
    url: str | None


class Proposal(_Strict):
    """The verdict of the agent, with what it relies on. Nobody confirmed it."""

    justification: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_JUSTIFICATION)
    ]
    supporting: list[EvidenceReference] = []
    contradicting: list[EvidenceReference] = []
    knowledge: list[KnowledgeReference] = []
    # Read, and never enough for a verdict.
    memories: list[UUID] = []
    open_questions: Annotated[
        list[Annotated[str, Field(max_length=MAX_OPEN_QUESTION)]],
        Field(max_length=MAX_OPEN_QUESTIONS),
    ] = []
    consulted: list[Consultation] = []
    limitations: list[Limitation] = []
    # It must not be used before a person looked at it.
    requires_review: bool


class HumanVerdict(ApiModel):
    """The answer of a person. It stays apart from what the agent proposed."""

    verdict: Verdict
    comment: (
        Annotated[
            str,
            # PostgreSQL stores no NUL.
            StringConstraints(
                strip_whitespace=True, min_length=1, max_length=MAX_COMMENT, pattern=r"^[^\x00]*$"
            ),
        ]
        | None
    ) = None


class ValidationParameters(ApiModel):
    finding_id: UUID


class ValidationResult(ApiModel):
    """Codes only: the text is in `finding_analyses`, which goes away with the finding."""

    finding_id: UUID
    # Of the agent.
    verdict: Verdict
    termination: Termination


class ValidationState(_Strict):
    """Written after each step. The run and its project are in `agent_runs`, and only there."""

    finding_id: str
    category: Category | None = None
    skill: SkillRef | None = None
    # The rule reports that something is absent.
    absence: bool = False

    # What was read
    references: dict[str, Reference] = {}
    consulted: list[Consultation] = []

    # Of these, by their label, what has no room in a request.
    left_out: list[str] = []

    # The loop
    iteration: int = 0
    answer: Decision | None = None
    wanted: Consultation | None = None
    refused: Problem | None = None
    refusals: int = 0
    open_questions: list[str] = []

    # The end
    termination: Termination | None = None
    verdict: Verdict | None = None
    proposal: Proposal | None = None
    review: HumanVerdict | None = None


class AgentVersions(ApiModel):
    """What produced a proposal, to compare two of them."""

    agent: str
    workflow_version: int
    prompt_version: int
    skill: SkillRef | None
    models: list[str]


class AnalysisOut(Record):
    run_id: UUID
    run_status: RunStatus
    finding_id: UUID
    category: Category | None = Field(description="Null: the agent does not support it.")
    proposed_verdict: Verdict = Field(description="Of the agent. Nobody confirmed it.")
    termination: Termination
    justification: str
    supporting: list[EvidenceReference]
    contradicting: list[EvidenceReference]
    knowledge: list[KnowledgeReference]
    open_questions: list[str]
    limitations: list[Limitation]
    versions: AgentVersions
    review_status: ReviewStatus
    reviewed_verdict: Verdict | None = Field(description="Of a person.")
    review_comment: str | None
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    created_at: datetime
