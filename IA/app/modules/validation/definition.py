"""Who the Validation Agent is, what it may use, and when it has to stop."""

from collections.abc import Mapping
from dataclasses import dataclass

from app.ai.enums import ProfileName
from app.modules.agent_harness.workflow import Limits
from app.modules.tools.catalog import (
    EVIDENCE_ALERTS,
    EVIDENCE_EXCHANGE,
    FINDING_GET,
    FINDING_OCCURRENCES,
    FINDING_RULE,
    KNOWLEDGE_SEARCH,
    MEMORY_SEARCH,
)
from app.modules.tools.contracts import ToolPermission
from app.modules.validation.enums import Category, Verdict


@dataclass(frozen=True, slots=True)
class AgentDefinition:
    id: str
    name: str
    description: str
    # Raise it with any change of the graph, of its state, of its rules or of a tool.
    workflow_version: int
    # Raise it with any change of `prompts.py`.
    prompt_version: int
    # Its models are chosen in the AI settings, local or not.
    profile: ProfileName
    skills: Mapping[Category, str]
    tools: frozenset[str]
    permissions: frozenset[ToolPermission]
    # Decisions of the model, with those that the code refuses.
    max_iterations: int
    max_refusals: int
    # Read before each decision: the last one may go over.
    max_tokens: int
    max_seconds: int
    # Of the harness. They stop a run that did not stop by itself.
    limits: Limits
    # Never used before a person looked at them. A wrong FALSE_POSITIVE hides a weakness.
    reviewed: frozenset[Verdict]


AGENT = AgentDefinition(
    id="finding-validation",
    name="Validation Agent",
    description=(
        "Assesses one finding from what is already stored, and proposes a verdict with its"
        " evidence. It sends nothing to the application."
    ),
    workflow_version=2,
    prompt_version=1,
    profile=ProfileName.REASONING,
    skills={
        Category.SECURITY_HEADERS: "security-headers-review",
        Category.COOKIES: "cookie-security-review",
        Category.INFORMATION_DISCLOSURE: "information-disclosure-review",
        Category.MIXED_CONTENT: "mixed-content-review",
        Category.CORS: "cors-configuration-review",
        Category.SQL_INJECTION: "sql-injection-review",
        Category.CROSS_SITE_SCRIPTING: "cross-site-scripting-review",
        Category.BROKEN_ACCESS_CONTROL: "access-control-review",
        Category.SERVER_SIDE_REQUEST_FORGERY: "ssrf-review",
    },
    tools=frozenset(
        tool.name
        for tool in (
            FINDING_GET,
            FINDING_OCCURRENCES,
            FINDING_RULE,
            EVIDENCE_ALERTS,
            EVIDENCE_EXCHANGE,
            KNOWLEDGE_SEARCH,
            MEMORY_SEARCH,
        )
    ),
    permissions=frozenset(
        {
            ToolPermission.FINDINGS_READ,
            ToolPermission.EVIDENCE_READ,
            ToolPermission.KNOWLEDGE_READ,
            ToolPermission.MEMORY_READ,
        }
    ),
    max_iterations=8,
    max_refusals=3,
    max_tokens=60_000,
    max_seconds=240,
    limits=Limits(steps=30, llm_calls=12, output_tokens=800, seconds=300),
    reviewed=frozenset({Verdict.FALSE_POSITIVE, Verdict.INCONCLUSIVE}),
)
