"""The passages in Qdrant, by meaning and by words. It holds no text: PostgreSQL does."""

from collections.abc import AsyncGenerator, Sequence
from contextlib import asynccontextmanager
from uuid import UUID

import httpx
from qdrant_client import AsyncQdrantClient
from qdrant_client import models as q
from qdrant_client.http.exceptions import ApiException

from app.modules.knowledge.enums import KnowledgeSource, PassageKind
from app.modules.knowledge.sources import Passage

# One Qdrant for each deployment: a synchronization drops the other collections of this name.
_PREFIX = "knowledge_"
_MEANING = "meaning"
_WORDS = "words"
# Computed by Qdrant itself.
_BM25 = "qdrant/bm25"
# In words, for BM25. The passages of the first synchronization had 118 on average.
_AVERAGE_LENGTH = 120


class IndexUnavailableError(Exception):
    """Qdrant does not answer, or lost the collection."""


@asynccontextmanager
async def _asking() -> AsyncGenerator[None]:
    try:
        yield
    except (ApiException, httpx.HTTPError, OSError) as error:
        # The reason may name a host.
        raise IndexUnavailableError(type(error).__name__) from None


def collection_of(sync_id: UUID) -> str:
    return f"{_PREFIX}{sync_id.hex}"


def _words(text: str) -> q.Document:
    return q.Document(text=text, model=_BM25, options=q.Bm25Config(avg_len=_AVERAGE_LENGTH))


def _only(
    source: KnowledgeSource | None = None, documents: Sequence[str] | None = None
) -> q.Filter:
    """An alert is where a search starts, never what it finds."""
    must: list[q.Condition] = []
    if source:
        must.append(q.FieldCondition(key="source", match=q.MatchValue(value=source.value)))
    if documents is not None:
        must.append(q.FieldCondition(key="document", match=q.MatchAny(any=list(documents))))
    alerts = q.FieldCondition(key="kind", match=q.MatchValue(value=PassageKind.ALERT.value))
    return q.Filter(must=must, must_not=[alerts])


class KnowledgeCollection:
    def __init__(self, client: AsyncQdrantClient, name: str) -> None:
        self._client = client
        self.name = name

    async def create(self, dimensions: int) -> None:
        """Empty, even when a worker that died had started to fill it."""
        async with _asking():
            await self._client.delete_collection(self.name)
            await self._client.create_collection(
                self.name,
                vectors_config={
                    _MEANING: q.VectorParams(size=dimensions, distance=q.Distance.COSINE)
                },
                sparse_vectors_config={_WORDS: q.SparseVectorParams(modifier=q.Modifier.IDF)},
            )
            for field in ("source", "kind", "document"):
                await self._client.create_payload_index(
                    self.name, field, q.PayloadSchemaType.KEYWORD
                )

    async def add(self, passages: Sequence[Passage], vectors: Sequence[list[float]]) -> None:
        points = [
            q.PointStruct(
                id=str(passage.id),
                vector={_MEANING: vector, _WORDS: _words(passage.text)},
                payload={
                    "source": passage.source.value,
                    "kind": passage.kind.value,
                    "document": passage.document,
                },
            )
            for passage, vector in zip(passages, vectors, strict=True)
        ]
        async with _asking():
            await self._client.upsert(self.name, points, wait=True)

    async def count(self) -> int:
        async with _asking():
            return (await self._client.count(self.name, exact=True)).count

    async def drop(self) -> None:
        async with _asking():
            await self._client.delete_collection(self.name)

    async def drop_the_others(self) -> None:
        async with _asking():
            for found in (await self._client.get_collections()).collections:
                if found.name.startswith(_PREFIX) and found.name != self.name:
                    await self._client.delete_collection(found.name)

    async def close_to(
        self,
        passage_id: UUID,
        limit: int,
        source: KnowledgeSource | None = None,
        documents: Sequence[str] | None = None,
        min_score: float | None = None,
    ) -> list[tuple[UUID, float]]:
        """By meaning, from a passage that is already there: no model is asked."""
        return await self._query(
            str(passage_id), _MEANING, _only(source, documents), limit, min_score
        )

    async def by_meaning(self, vector: list[float], limit: int) -> list[tuple[UUID, float]]:
        return await self._query(vector, _MEANING, _only(), limit)

    async def by_words(self, text: str, limit: int) -> list[tuple[UUID, float]]:
        return await self._query(_words(text), _WORDS, _only(), limit)

    async def _query(
        self,
        query: str | list[float] | q.Document,
        using: str,
        only: q.Filter,
        limit: int,
        min_score: float | None = None,
    ) -> list[tuple[UUID, float]]:
        async with _asking():
            found = await self._client.query_points(
                self.name,
                query=query,
                using=using,
                query_filter=only,
                limit=limit,
                score_threshold=min_score,
                with_payload=False,
            )
        return [(UUID(str(point.id)), point.score) for point in found.points]
