"""What is known, and the last update."""

from collections.abc import Collection

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.knowledge.enums import KnowledgeSource
from app.modules.knowledge.schemas import KnowledgeOut, SourceOut
from app.modules.knowledge.sources import SOURCES
from app.modules.knowledge.sync import embedding_model, is_running
from app.modules.knowledge.tables import KnowledgeIndex, KnowledgeSourceState

_LOST = "The worker stopped before the end. Start the update again."


async def sources_out(
    session: AsyncSession, wanted: Collection[KnowledgeSource]
) -> list[SourceOut]:
    read = {row.source: row for row in await session.scalars(select(KnowledgeSourceState))}
    found: list[SourceOut] = []
    for source, info in SOURCES.items():
        if source not in wanted:
            continue
        row = read.get(source)
        found.append(
            SourceOut(
                source=source,
                name=info.name,
                home_url=info.home_url,
                license=info.license,
                license_url=info.license_url,
                notice=info.notice,
                version=row and row.version,
                synced_at=row and row.synced_at,
                passages=row.passages if row else 0,
                added=row.added if row else 0,
                removed=row.removed if row else 0,
            )
        )
    return found


async def read_state(session: AsyncSession) -> KnowledgeOut:
    row = await session.get(KnowledgeIndex, 1)
    built = row is not None and row.collection is not None
    unfinished = row is not None and row.finished_at is None
    waiting = row is not None and unfinished and row.heartbeat_at is None
    running = row is not None and is_running(row)
    error = row and row.error
    if unfinished and not waiting and not running:
        error = _LOST
    return KnowledgeOut(
        built_at=row and row.built_at,
        rebuild_needed=built
        and row is not None
        and (row.model_id is None or row.model_id != await embedding_model(session)),
        waiting=waiting,
        running=running,
        done=row.done if row else 0,
        total=row.total if row else 0,
        requested_at=row and row.requested_at,
        finished_at=row and row.finished_at,
        error=error,
        sources=await sources_out(session, SOURCES.keys()),
    )
