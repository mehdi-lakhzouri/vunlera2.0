"""Reads every source again and builds a new index, or changes nothing.

The former passages answer until the new ones are complete: one transaction replaces them, and
names the collection that goes with them.
"""

import asyncio
import statistics
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import CursorResult, delete, func, insert, or_, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.enums import ProfileName
from app.ai.errors import LlmError, LlmErrorCode
from app.ai.service import LlmService, Origin
from app.ai.tables import AiModelProfile
from app.core.credentials import CredentialCipher
from app.core.exceptions import conflict
from app.core.logging import get_logger
from app.core.resources import Resources
from app.integrations.github import DownloadError
from app.modules.knowledge.enums import KnowledgeSource, PassageKind
from app.modules.knowledge.index import (
    IndexUnavailableError,
    KnowledgeCollection,
    collection_of,
)
from app.modules.knowledge.sources import Passage, Reading, download, read_alerts
from app.modules.knowledge.tables import KnowledgeIndex, KnowledgePassage, KnowledgeSourceState

logger = get_logger(__name__)

# With a model that only has a processor to run on.
LONGEST_SECONDS = 2 * 3_600
# A worker that says nothing for so long is dead. Longer than any request to a model.
LOST_AFTER = timedelta(minutes=10)
_BATCH = 128
_WAIT_SECONDS = 5
_ROWS = 500
# A source that loses more is broken, or was tampered with.
_KEPT_AT_LEAST = 0.5
# Fewer alerts that name a document say nothing about the others.
_ENOUGH_CITATIONS = 8

# The policy counts the requests of everybody: this one can wait.
_BUSY = frozenset({LlmErrorCode.TOO_MANY_REQUESTS, LlmErrorCode.TOO_MANY_CONCURRENT_REQUESTS})
_TOO_MUCH = frozenset({LlmErrorCode.TOO_MANY_TOKENS, LlmErrorCode.TIMEOUT})


class SyncError(Exception):
    """The message is ours, and shown to administrators."""


class _ReplacedError(Exception):
    """Another synchronization was asked for meanwhile."""


async def embedding_model(session: AsyncSession) -> UUID | None:
    return await session.scalar(
        select(AiModelProfile.primary_model_id).where(
            AiModelProfile.name == ProfileName.EMBEDDING, AiModelProfile.enabled
        )
    )


def is_running(row: KnowledgeIndex) -> bool:
    return (
        row.finished_at is None
        and row.heartbeat_at is not None
        and row.heartbeat_at > datetime.now(UTC) - LOST_AFTER
    )


async def request(session: AsyncSession, actor_id: UUID) -> UUID:
    """One at a time. One that waits, or whose worker died, gives its place."""
    if await embedding_model(session) is None:
        raise conflict("Choose an embedding model in the profiles first.")
    row = await session.get(KnowledgeIndex, 1, with_for_update=True)
    if row and is_running(row):
        raise conflict("The knowledge is already being updated.")
    sync_id = uuid4()
    asked = {
        "sync_id": sync_id,
        "requested_at": datetime.now(UTC),
        "requested_by": actor_id,
        "heartbeat_at": None,
        "finished_at": None,
        "done": 0,
        "total": 0,
        "error": None,
    }
    await session.execute(
        upsert(KnowledgeIndex)
        .values(id=1, **asked)
        .on_conflict_do_update(index_elements=["id"], set_=asked)
    )
    return sync_id


@dataclass(slots=True)
class _Sync:
    resources: Resources
    id: UUID

    async def mark(self, **values: Any) -> None:
        """Also tells that this worker is alive."""
        async with self.resources.database.sessions.begin() as session:
            result = await session.execute(
                update(KnowledgeIndex)
                .where(KnowledgeIndex.sync_id == self.id, KnowledgeIndex.finished_at.is_(None))
                .values(heartbeat_at=datetime.now(UTC), **values)
            )
            if not isinstance(result, CursorResult) or not result.rowcount:
                raise _ReplacedError


async def _claim(resources: Resources, sync_id: UUID) -> UUID | None:
    """Who asked for it. None: it is done, replaced, or in the hands of another worker."""
    now = datetime.now(UTC)
    async with resources.database.sessions.begin() as session:
        return await session.scalar(
            update(KnowledgeIndex)
            .where(
                KnowledgeIndex.sync_id == sync_id,
                KnowledgeIndex.finished_at.is_(None),
                or_(
                    KnowledgeIndex.heartbeat_at.is_(None),
                    KnowledgeIndex.heartbeat_at < now - LOST_AFTER,
                ),
            )
            .values(heartbeat_at=now)
            .returning(KnowledgeIndex.requested_by)
        )


async def fail(resources: Resources, sync_id: UUID, message: str) -> None:
    async with resources.database.sessions.begin() as session:
        await session.execute(
            update(KnowledgeIndex)
            .where(KnowledgeIndex.sync_id == sync_id, KnowledgeIndex.finished_at.is_(None))
            .values(finished_at=datetime.now(UTC), error=message[:500])
        )


async def run_sync(resources: Resources, sync_id: UUID) -> None:
    """Delivered twice, it does nothing the second time."""
    actor_id = await _claim(resources, sync_id)
    if actor_id is None:
        return
    logger.info("Knowledge update started", event_type="knowledge.sync_started")
    started = time.monotonic()
    error = "The update stopped unexpectedly. Start it again."
    try:
        async with asyncio.timeout(LONGEST_SECONDS):
            await _build(_Sync(resources, sync_id), Origin(user_id=actor_id))
        error = None
    except (SyncError, DownloadError) as failure:
        error = str(failure)
    except LlmError as failure:
        error = f"The embedding model failed: {failure.message}"
    except IndexUnavailableError:
        error = "Qdrant does not answer."
    except TimeoutError:
        error = "The update took too long."
    except _ReplacedError:
        error = None
        logger.info("Knowledge update replaced", event_type="knowledge.sync_replaced")
        return
    finally:
        if error:
            await fail(resources, sync_id, error)
            logger.warning(
                "Knowledge not updated", event_type="knowledge.sync_failed", reason=error
            )
    logger.info(
        "Knowledge update ended",
        event_type="knowledge.sync_ended",
        succeeded=error is None,
        duration_ms=round((time.monotonic() - started) * 1000),
    )


async def _build(sync: _Sync, origin: Origin) -> None:
    resources = sync.resources
    if resources.qdrant is None:
        raise SyncError("Qdrant is not configured.")
    async with resources.database.sessions() as session:
        model_id = await embedding_model(session)
        known = {s.source: s.passages for s in await session.scalars(select(KnowledgeSourceState))}
        alerts = await read_alerts(session)
    readings = await download() | {KnowledgeSource.ZAP_ALERTS: alerts}
    _check(readings, known)
    passages = list({p.id: p for reading in readings.values() for p in reading.passages}.values())
    await sync.mark(total=len(passages))

    collection = KnowledgeCollection(resources.qdrant, collection_of(sync.id))
    try:
        await _fill(sync, collection, passages, model_id, origin)
        min_score = await _closest_citations(collection, passages)
        async with resources.database.sessions.begin() as session:
            await _replace(session, sync, readings, passages)
            await session.execute(
                update(KnowledgeIndex).values(
                    collection=collection.name,
                    built_at=func.now(),
                    finished_at=func.now(),
                    model_id=model_id,
                    min_score=min_score,
                )
            )
    except BaseException:
        # What answers now is untouched. Shielded: also when the worker stops.
        await asyncio.shield(_forget(collection))
        raise
    try:
        await collection.drop_the_others()
    except IndexUnavailableError:
        logger.warning("Old knowledge not removed", event_type="knowledge.not_removed")


async def _forget(collection: KnowledgeCollection) -> None:
    try:
        await collection.drop()
    except IndexUnavailableError:
        # The next synchronization that succeeds removes it.
        logger.warning("Unfinished knowledge not removed", event_type="knowledge.not_removed")


def _check(readings: dict[KnowledgeSource, Reading], known: dict[KnowledgeSource, int]) -> None:
    for source, reading in readings.items():
        # The rules follow the ZAP instance, which an administrator may replace.
        if source is KnowledgeSource.ZAP_ALERTS:
            continue
        found, before = len(reading.passages), known.get(source, 0)
        if not found or found < before * _KEPT_AT_LEAST:
            raise SyncError(
                f"{source.value} only gives {found} passages, against {before} before."
                " Nothing was changed."
            )


async def _fill(
    sync: _Sync,
    collection: KnowledgeCollection,
    passages: Sequence[Passage],
    model_id: UUID | None,
    origin: Origin,
) -> None:
    settings = sync.resources.settings
    llm = LlmService(sync.resources.database, CredentialCipher(settings.credential_encryption_key))
    done, size = 0, _BATCH
    while done < len(passages):
        batch = passages[done : done + size]
        try:
            embedded = await llm.embed([passage.text for passage in batch], origin)
        except LlmError as error:
            if error.code in _BUSY:
                await sync.mark()
                await asyncio.sleep(_WAIT_SECONDS)
                continue
            if error.code in _TOO_MUCH and size > 1:
                await sync.mark()
                size //= 2
                continue
            raise
        if embedded.model_id != model_id:
            raise SyncError("The embedding model changed during the update. Start it again.")
        if done == 0:
            await collection.create(len(embedded.output[0]))
        await collection.add(batch, embedded.output)
        done += len(batch)
        await sync.mark(done=done)
    if await collection.count() != len(passages):
        raise SyncError("Qdrant did not keep every passage. Start the update again.")


async def _closest_citations(
    collection: KnowledgeCollection, passages: Sequence[Passage]
) -> float | None:
    """How close an alert is to a document that answers it, for this model.

    The scores of two models cannot be compared, so no number can be written here. But the
    documentation of ZAP names a document for some alerts: three out of four are closer to it
    than the score that is returned.
    """
    documents = {p.document for p in passages if p.source is KnowledgeSource.CHEAT_SHEETS}
    scores: list[float] = []
    for passage in passages:
        cited = documents.intersection(passage.cites)
        if passage.kind is PassageKind.ALERT and cited:
            found = await collection.close_to(passage.id, 1, documents=sorted(cited))
            scores.extend(score for _, score in found)
    if len(scores) < _ENOUGH_CITATIONS:
        return None
    return statistics.quantiles(scores, n=4)[0]


async def _replace(
    session: AsyncSession,
    sync: _Sync,
    readings: dict[KnowledgeSource, Reading],
    passages: Sequence[Passage],
) -> None:
    row = await session.get(KnowledgeIndex, 1, with_for_update=True)
    if row is None or row.sync_id != sync.id or row.finished_at:
        raise _ReplacedError
    before: dict[KnowledgeSource, set[UUID]] = {source: set() for source in readings}
    for source, passage_id in await session.execute(
        select(KnowledgePassage.source, KnowledgePassage.id)
    ):
        before[source].add(passage_id)
    await session.execute(delete(KnowledgePassage))
    rows = [
        {
            "id": p.id,
            "source": p.source,
            "kind": p.kind,
            "position": position,
            "title": p.title,
            "headings": list(p.headings),
            "content": p.content,
            "url": p.url,
            "sha256": p.sha256,
            "refs": list(p.refs),
            "broader": list(p.broader),
            "cites": list(p.cites),
        }
        for position, p in enumerate(passages)
    ]
    for start in range(0, len(rows), _ROWS):
        await session.execute(insert(KnowledgePassage), rows[start : start + _ROWS])
    for source, reading in readings.items():
        now = {p.id for p in reading.passages}
        values = {
            "version": reading.version,
            "synced_at": func.now(),
            "passages": len(now),
            "added": len(now - before[source]),
            "removed": len(before[source] - now),
        }
        await session.execute(
            upsert(KnowledgeSourceState)
            .values(source=source, **values)
            .on_conflict_do_update(index_elements=["source"], set_=values)
        )
