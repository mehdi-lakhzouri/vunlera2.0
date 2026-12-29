"""The memory, without any service."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.context.builder import MEMORY_RULE, RULES, ContextBuilder
from app.modules.context.contracts import Block, BlockKind, Context, DataClassification
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.retrieval import as_blocks
from app.modules.memory.schemas import MAX_SUMMARY, MemoryItem, MemoryList, NewMemory
from app.modules.memory.service import fingerprint
from app.modules.tools.contracts import ToolResult

S = MemoryStatus


@pytest.mark.parametrize(
    "values",
    [
        {"summary": " "},
        {"summary": "x" * (MAX_SUMMARY + 1)},
        {"summary": "a\x00b"},
        {"summary": "Fine.", "status": "VALIDATED"},
        {"summary": "Fine.", "reviewed_by": uuid4()},
        {"summary": "Fine.", "project_id": uuid4()},
        {"summary": "Fine.", "reasoning": "First, I thought"},
        {"summary": "Fine.", "alert_ids": frozenset({uuid4()})},
        {
            "summary": "Fine.",
            "finding_id": uuid4(),
            "alert_ids": frozenset(uuid4() for _ in range(6)),
        },
    ],
)
def test_what_a_workflow_cannot_write(values):
    with pytest.raises(ValidationError):
        NewMemory(**({"status": S.PROPOSAL} | values))


def test_the_text_is_not_in_the_errors():
    assert "private" not in repr(NewMemory(status=S.PROPOSAL, summary="A private sentence."))


def test_the_same_statement_has_the_same_fingerprint():
    assert fingerprint("The  page\nis Safe.") == fingerprint("the page is safe.")
    assert fingerprint("The page is safe.") != fingerprint("The page is not safe.")


def _found(*statuses: MemoryStatus) -> ToolResult[MemoryList]:
    items = [
        MemoryItem(
            id=uuid4(),
            status=status,
            # Longer than the sentence which tells that something was left out.
            summary=f"{status} says so. {'word ' * 60}",
            created_at=datetime(2026, 5, 4, tzinfo=UTC),
            outdated=False,
            alert_ids=[],
            run_id=uuid4(),
            workflow="SAMPLE",
            workflow_version=1,
        )
        for status in statuses
    ]
    return ToolResult("memory.search", MemoryList(items=items, total=len(items)))


async def _words(text: str) -> int:
    return len(text.split())


async def test_the_word_of_a_person_is_the_last_to_go():
    current = Block(BlockKind.DOCUMENT, "The current page.", DataClassification.INTERNAL)
    blocks = as_blocks(_found(S.PROPOSAL, S.OBSERVATION, S.CORRECTED, S.VALIDATED))
    builder = ContextBuilder(Context("Summarise.", (current, *blocks)), None)
    kept: list[list[str]] = []
    for room in range(500, 100, -1):
        _, user = await builder.compose(room, _words)
        # What the run read itself never goes.
        assert "The current page." in user.content
        told = [status.value for status in S if f"{status} says so." in user.content]
        if told not in kept:
            kept.append(told)
    assert kept == [
        ["OBSERVATION", "PROPOSAL", "VALIDATED", "CORRECTED"],
        ["OBSERVATION", "VALIDATED", "CORRECTED"],
        ["VALIDATED", "CORRECTED"],
        ["CORRECTED"],
        [],
    ]


async def test_the_rule_comes_with_the_memory():
    blocks = as_blocks(_found(S.PROPOSAL))
    assert Context("Summarise.", blocks).is_confidential
    system, _ = await ContextBuilder(Context("Summarise.", blocks), None).compose(999, _words)
    assert system.content.endswith(f"{RULES}\n{MEMORY_RULE}")
    assert as_blocks(_found()) == ()
    system, _ = await ContextBuilder(Context("Summarise.", ()), None).compose(999, _words)
    assert MEMORY_RULE not in system.content
