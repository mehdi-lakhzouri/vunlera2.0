"""Reads the memory for a workflow: `search` through the tool `memory.search`, then `as_blocks`."""

from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agent_harness.tables import AgentRun
from app.modules.context.contracts import Block, BlockKind
from app.modules.findings.tables import Finding
from app.modules.memory.enums import MemoryStatus
from app.modules.memory.schemas import MAX_MEMORIES, MemoryItem, MemoryList, MemoryQuery
from app.modules.memory.tables import AgentMemory
from app.modules.tools.contracts import ToolResult

# When the room is short. All of them are below what a workflow requires.
_PRIORITIES = {
    MemoryStatus.PROPOSAL: 0,
    MemoryStatus.OBSERVATION: 1,
    MemoryStatus.VALIDATED: 2,
    MemoryStatus.CORRECTED: 2,
}


async def search(session: AsyncSession, project_id: UUID, query: MemoryQuery) -> MemoryList:
    """The decisions of a person first, then the most recent.

    The run and the finding have to be of this project too, whatever the memory says.
    """
    rows = await session.execute(
        select(
            AgentMemory,
            AgentRun.workflow,
            AgentRun.workflow_version,
            # A scan or an import observed it again.
            func.coalesce(Finding.updated_at > AgentMemory.created_at, False).label("outdated"),
            func.count().over().label("total"),
        )
        .join(
            AgentRun,
            (AgentRun.id == AgentMemory.run_id) & (AgentRun.project_id == project_id),
        )
        .outerjoin(
            Finding, (Finding.id == AgentMemory.finding_id) & (Finding.project_id == project_id)
        )
        .where(
            AgentMemory.project_id == project_id,
            AgentMemory.finding_id.is_not_distinct_from(query.finding_id),
            or_(AgentMemory.finding_id.is_(None), Finding.id.is_not(None)),
            AgentMemory.expires_at > func.now(),
        )
        .order_by(AgentMemory.reviewed_by.is_(None), AgentMemory.created_at.desc(), AgentMemory.id)
        .limit(MAX_MEMORIES)
    )
    found = rows.all()
    return MemoryList(
        items=[
            MemoryItem(
                id=memory.id,
                status=memory.status,
                summary=memory.summary,
                created_at=memory.created_at,
                outdated=outdated,
                alert_ids=memory.alert_ids,
                run_id=memory.run_id,
                workflow=workflow,
                workflow_version=version,
            )
            for memory, workflow, version, outdated, _ in found
        ],
        total=found[0].total if found else 0,
    )


def as_blocks(found: ToolResult[MemoryList]) -> tuple[Block, ...]:
    """One each, so that the least useful ones go first. No memory gives no block."""
    return tuple(
        Block(
            BlockKind.MEMORY,
            {
                "status": item.status.value,
                "summary": item.summary,
                "recordedAt": item.created_at.date().isoformat(),
                "outdated": item.outdated,
            },
            found.classification,
            # For the logs: which one the model read.
            version=str(item.id),
            required=False,
            priority=_PRIORITIES[item.status],
        )
        for item in found.data.items
    )
