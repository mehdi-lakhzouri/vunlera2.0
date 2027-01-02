"""Reads what the model asked for. It is the only place that knows which tool answers.

The arguments come from the run and from what was read before, never from the model.
"""

from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from uuid import UUID

from pydantic.main import IncEx

from app.modules.agent_harness.workflow import AgentContext
from app.modules.context.contracts import Block, BlockKind
from app.modules.findings.enums import ExchangeKind
from app.modules.knowledge.retrieval import as_blocks as passages
from app.modules.memory.retrieval import as_blocks as memories
from app.modules.tools.catalog import (
    EVIDENCE_ALERTS,
    EVIDENCE_EXCHANGE,
    FINDING_GET,
    FINDING_OCCURRENCES,
    FINDING_RULE,
    KNOWLEDGE_SEARCH,
    MEMORY_SEARCH,
    FindingDetail,
)
from app.modules.tools.contracts import ToolModel, ToolResult
from app.modules.tools.errors import ToolError, ToolErrorCode
from app.modules.tools.gateway import ToolGateway
from app.modules.validation.checks import checked
from app.modules.validation.enums import Category, ReferenceKind, Source
from app.modules.validation.grounding import is_a_status, is_hidden
from app.modules.validation.schemas import Consultation, Reference, ValidationState

# Close to the weakness of the finding. More would hide the evidence.
_PASSAGES = 3
# When the room is short, the first exchange is the last to go: the next ones mostly repeat it.
# The memories and the extracts have lower ones of their own.
_FIRST_EXCHANGE = 40
_PRIORITIES = {
    Source.EVIDENCE: 30,
    Source.EXCHANGE: 25,
    Source.RULE: 20,
    Source.OCCURRENCES: 10,
}
# Their rules only read the headers: a page would take the room of the evidence, for nothing.
_HEADERS_ONLY = frozenset({Category.SECURITY_HEADERS, Category.COOKIES})
_BODIES = {"request_body", "response_body", "response_body_whole", "attack_encoded"}
# The run goes on without it, and the model is told. The other failures end the run.
_UNAVAILABLE = frozenset(
    {
        ToolErrorCode.TOOL_RESOURCE_NOT_FOUND,
        ToolErrorCode.TOOL_TIMEOUT,
        ToolErrorCode.TOOL_OUTPUT_TOO_LARGE,
    }
)


@dataclass(frozen=True, slots=True)
class _Read:
    blocks: tuple[Block, ...]
    # Those that are new, or that say more than before.
    references: dict[str, Reference] = field(default_factory=dict[str, Reference])
    found: int = 0
    total: int = 0


class Reader:
    """Of one execution. A checkpoint only holds references: after a crash, it reads again."""

    def __init__(self) -> None:
        self._finding: ToolResult[FindingDetail] | None = None
        self._read: dict[tuple[Source, str | None], tuple[Block, ...]] = {}
        # Read before a crash, and gone since. By their label.
        self.lost: set[str] = set()

    async def finding(self, context: AgentContext, finding_id: str) -> FindingDetail:
        return (await self._detail(context.tools, finding_id)).data

    async def consult(
        self, context: AgentContext, state: ValidationState, wanted: Consultation
    ) -> tuple[Consultation, dict[str, Reference]]:
        """What was found, and all the references that are known since then."""
        try:
            read = await self._from(context.tools, state, wanted)
        except ToolError as error:
            if error.code not in _UNAVAILABLE:
                raise
            return wanted.model_copy(update={"failed": True}), _without_exchange(state, wanted)
        self._read[wanted.source, wanted.reference] = read.blocks
        done = wanted.model_copy(update={"found": read.found, "total": read.total})
        return done, state.references | read.references

    async def blocks(self, context: AgentContext, state: ValidationState) -> tuple[Block, ...]:
        """The finding, then all that was read about it."""
        finding = await self._detail(context.tools, state.finding_id)
        # What a person decided is in the history, where the model reads that it proves nothing.
        about = _block(finding, _told(finding.data, exclude={"id", "review_state"}))
        told: list[Block] = [about]
        first = _FIRST_EXCHANGE
        for done in state.consulted:
            if done.failed:
                continue
            key = (done.source, done.reference)
            if key not in self._read:
                self._read[key] = await self._again(context.tools, state, done)
            for block in self._read[key]:
                priority = block.priority
                if done.source is Source.EXCHANGE:
                    priority, first = max(first, priority), 0
                told.append(replace(block, priority=priority, label=block.label or done.label))
        return tuple(told)

    async def _again(
        self, tools: ToolGateway, state: ValidationState, done: Consultation
    ) -> tuple[Block, ...]:
        """A verdict cannot rest on what is no longer there."""
        try:
            return (await self._from(tools, state, done)).blocks
        except ToolError as error:
            if error.code not in _UNAVAILABLE:
                raise
            self.lost.add(done.label)
            return ()

    async def _detail(self, tools: ToolGateway, finding_id: str) -> ToolResult[FindingDetail]:
        if self._finding is None:
            self._finding = await tools.call(FINDING_GET, {"findingId": finding_id})
        return self._finding

    async def _from(
        self, tools: ToolGateway, state: ValidationState, wanted: Consultation
    ) -> _Read:
        about: dict[str, object] = {"findingId": state.finding_id}
        priority = _PRIORITIES.get(wanted.source, 0)
        match wanted.source:
            case Source.EVIDENCE:
                return await _evidence(tools, about, state, priority)
            case Source.EXCHANGE:
                finding = (await self._detail(tools, state.finding_id)).data
                return await _exchange(tools, finding, state, wanted.reference or "", priority)
            case Source.OCCURRENCES:
                seen = await tools.call(FINDING_OCCURRENCES, about)
                block = _block(seen, _told(seen.data), priority)
                return _Read((block,), found=len(seen.data.items), total=seen.data.total)
            case Source.RULE:
                rule = await tools.call(FINDING_RULE, about)
                known = Reference(
                    kind=ReferenceKind.RULE,
                    id=rule.data.alert_ref,
                    title=rule.data.title,
                    url=rule.data.documentation_url,
                )
                block = _block(rule, {"reference": "R1"} | _told(rule.data), priority)
                return _Read((block,), {"R1": known}, 1, 1)
            case Source.KNOWLEDGE:
                return await self._knowledge(tools, state)
            case Source.HISTORY:
                left = await tools.call(MEMORY_SEARCH, about)
                ids = [item.id for item in left.data.items]
                known = {
                    name: Reference(kind=ReferenceKind.MEMORY, id=str(memory_id))
                    for memory_id, name in _names("M", ids, state).items()
                }
                return _Read(memories(left), known, len(ids), left.data.total)

    async def _knowledge(self, tools: ToolGateway, state: ValidationState) -> _Read:
        """The question is the name of the rule and its weakness: nothing of the application."""
        finding = (await self._detail(tools, state.finding_id)).data
        found = await tools.call(
            KNOWLEDGE_SEARCH,
            {"query": finding.title, "cweId": finding.cwe_id, "limit": _PASSAGES},
        )
        names = _names("K", [item.id for item in found.data.items], state)
        known = {
            names[item.id]: Reference(
                kind=ReferenceKind.PASSAGE,
                id=str(item.id),
                title=f"{item.title}: {item.section}"[:300],
                url=item.url,
            )
            for item in found.data.items
            if item.id in names
        }
        count = len(found.data.items)
        return _Read(passages(found, names), known, count, count)


async def _evidence(
    tools: ToolGateway, about: dict[str, object], state: ValidationState, priority: int
) -> _Read:
    alerts = await tools.call(EVIDENCE_ALERTS, about)
    names = _names("E", [item.alert_id for item in alerts.data.items], state)
    blocks: list[Block] = []
    known: dict[str, Reference] = {}
    # The scanner often repeats the same text for each alert.
    details: set[str | None] = set()
    for item in alerts.data.items:
        if (name := names.get(item.alert_id)) is None:
            continue
        repeated = {"details", "details_cut"} if item.details in details else set[str]()
        details.add(item.details)
        blocks.append(
            _block(
                alerts,
                {"reference": name} | _told(item, exclude={"alert_id"} | repeated),
                priority,
                f"{Source.EVIDENCE} of {name}",
            )
        )
        known[name] = state.references.get(name) or Reference(
            kind=ReferenceKind.EVIDENCE,
            id=str(item.alert_id),
            # A status alone is not a quote: it does not tell what failed.
            quoted=item.evidence is not None and not is_a_status(item.evidence),
            hidden=item.evidence is not None and is_hidden(item.evidence),
            has_exchange=item.has_exchange,
        )
    return _Read(tuple(blocks), known, len(blocks), alerts.data.total)


async def _exchange(
    tools: ToolGateway,
    finding: FindingDetail,
    state: ValidationState,
    name: str,
    priority: int,
) -> _Read:
    evidence = state.references[name]
    about: dict[str, object] = {"findingId": state.finding_id, "alertId": evidence.id}
    kept = await tools.call(EVIDENCE_EXCHANGE, about)
    # What was changed since it was collected is neither shown nor used. Without the answer that
    # raised the alert, the one before the attack says nothing.
    altered = any(one.kind is ExchangeKind.OBSERVED and not one.intact for one in kept.data.items)
    sound = [one for one in kept.data.items if one.intact and not altered]
    data = kept.data.model_copy(update={"items": sound})
    observed = next((one for one in sound if one.kind is ExchangeKind.OBSERVED), None)
    read = evidence.model_copy(
        update={
            "exchange_read": True,
            "altered": altered,
            "headers_whole": observed is not None
            and observed.response_head is not None
            and observed.response_head_whole,
            "quote_found": observed is not None and observed.quote_in_response,
            "check": checked(finding.alert_ref, finding.param, data),
        }
    )
    unused = _BODIES if state.category in _HEADERS_ONLY else set[str]()
    told = _told(data, exclude={"alert_id": True, "items": {"__all__": unused}})
    block = _block(kept, {"reference": name} | told, priority)
    return _Read((block,), {name: read}, len(kept.data.items), len(kept.data.items))


def _names(prefix: str, ids: Iterable[UUID], state: ValidationState) -> dict[UUID, str]:
    """E1, E2… in the order of the first reading. A later one gives a name to nothing new."""
    known = {
        reference.id: name
        for name, reference in state.references.items()
        if name.startswith(prefix)
    }
    if known:
        return {one: known[str(one)] for one in ids if str(one) in known}
    return {one: f"{prefix}{number}" for number, one in enumerate(ids, 1)}


def _without_exchange(state: ValidationState, wanted: Consultation) -> dict[str, Reference]:
    """An exchange that cannot be read is not waited for any more."""
    if wanted.reference is None:
        return state.references
    evidence = state.references[wanted.reference]
    return state.references | {
        wanted.reference: evidence.model_copy(update={"has_exchange": False})
    }


def _told(data: ToolModel, exclude: IncEx | None = None) -> dict[str, object]:
    return data.model_dump(mode="json", by_alias=True, exclude=exclude)


def _block[O: ToolModel](
    result: ToolResult[O],
    content: dict[str, object],
    priority: int | None = None,
    label: str = "",
) -> Block:
    """`priority`: None for what is always there."""
    return Block(
        BlockKind.TOOL_RESULT,
        content,
        result.classification,
        result.tool,
        result.version,
        required=priority is None,
        priority=priority or 0,
        label=label,
    )
