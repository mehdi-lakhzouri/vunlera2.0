"""Finds the passages: first what is about the same weakness, then what is close in meaning.

Qdrant only answers with identifiers. A passage that PostgreSQL does not have does not exist.
"""

import asyncio
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.errors import LlmError
from app.core.exceptions import not_found
from app.core.logging import get_logger
from app.core.resources import Resources
from app.modules.context.contracts import Block, BlockKind
from app.modules.findings.tables import Finding
from app.modules.knowledge.enums import (
    KnowledgeMatch,
    KnowledgeSearch,
    KnowledgeSource,
    PassageKind,
)
from app.modules.knowledge.index import IndexUnavailableError, KnowledgeCollection
from app.modules.knowledge.schemas import (
    GuidanceOut,
    KnowledgeFound,
    KnowledgeItem,
    KnowledgeQuery,
    PassageOut,
)
from app.modules.knowledge.state import sources_out
from app.modules.knowledge.sync import embedding_model
from app.modules.knowledge.tables import KnowledgeIndex, KnowledgePassage, KnowledgeSourceState
from app.modules.tools.contracts import Run, Services, ToolResult

logger = get_logger(__name__)

# On the page of a finding.
_FIXES = 4
_CITED = 2
_SAME_DOCUMENT = 2
# Read from the index, as some of them do not say how to fix.
_CLOSE = 16
# A local model that is not loaded yet needs longer: the words answer instead.
_EMBEDDING_SECONDS = 8

type _Found = list[tuple[KnowledgePassage, KnowledgeMatch]]


async def _about(
    session: AsyncSession, references: Sequence[str], *where: ColumnElement[bool], limit: int
) -> list[KnowledgePassage]:
    if not references:
        return []
    rows = await session.scalars(
        select(KnowledgePassage)
        .where(KnowledgePassage.refs.overlap(references), *where)
        .order_by(KnowledgePassage.position)
        .limit(limit)
    )
    return list(rows)


async def _read(session: AsyncSession, ids: Iterable[UUID]) -> list[KnowledgePassage]:
    """In the order of `ids`."""
    wanted = list(ids)
    found = {
        row.id: row
        for row in await session.scalars(
            select(KnowledgePassage).where(KnowledgePassage.id.in_(wanted))
        )
    }
    return [found[passage_id] for passage_id in wanted if passage_id in found]


def _matched(rows: Iterable[KnowledgePassage], match: KnowledgeMatch) -> _Found:
    return [(row, match) for row in rows]


# The page of a finding


async def guidance(
    session: AsyncSession, resources: Resources, project_id: UUID, finding_id: UUID
) -> GuidanceOut:
    """Only the rule and the weakness of the finding are used: never its address or its evidence."""
    finding = (
        await session.execute(
            select(Finding.alert_ref, Finding.cwe_id).where(
                Finding.id == finding_id, Finding.project_id == project_id
            )
        )
    ).one_or_none()
    if finding is None:
        raise not_found("Finding")
    index = await session.get(KnowledgeIndex, 1)
    if index is None or index.collection is None:
        return GuidanceOut(built_at=None, complete=False, fix=[], weakness=[], risk=[], sources=[])

    weakness = [f"CWE-{finding.cwe_id}"] if finding.cwe_id else []
    about = await _about(
        session, weakness, KnowledgePassage.source == KnowledgeSource.CWE, limit=20
    )
    fixes, complete = await _fixes(session, resources, index, finding.alert_ref)
    mitigations = [row for row in about if row.kind is PassageKind.FIX][:1]
    fixes += _matched(mitigations, KnowledgeMatch.SAME_CWE)
    described = [row for row in about if row.kind is PassageKind.WEAKNESS][:2]
    risks = await _risks(session, weakness, KnowledgeMatch.SAME_CWE)
    if not risks and about:
        risks = await _risks(session, about[0].broader, KnowledgeMatch.BROADER_CWE)

    shown = [*fixes, *_matched(described, KnowledgeMatch.SAME_CWE), *risks]
    return GuidanceOut(
        built_at=index.built_at,
        complete=complete,
        fix=_out(fixes),
        weakness=_out(_matched(described, KnowledgeMatch.SAME_CWE)),
        risk=_out(risks),
        sources=await sources_out(session, {row.source for row, _ in shown}),
    )


async def _risks(session: AsyncSession, weaknesses: Sequence[str], match: KnowledgeMatch) -> _Found:
    """What says best what each risk is comes first in its document."""
    rows = await _about(
        session,
        weaknesses,
        KnowledgePassage.source.in_([KnowledgeSource.TOP_10, KnowledgeSource.API_TOP_10]),
        KnowledgePassage.kind == PassageKind.RISK,
        limit=100,
    )
    first = {row.url: row for row in reversed(rows)}
    return _matched(sorted(first.values(), key=lambda row: row.position)[:2], match)


async def _fixes(
    session: AsyncSession, resources: Resources, index: KnowledgeIndex, alert_ref: str
) -> tuple[_Found, bool]:
    """From the alert, which is in the index too. False: the search could not be done."""
    alert = await session.scalar(
        select(KnowledgePassage).where(
            KnowledgePassage.refs.contains([f"ZAP-{alert_ref}"]),
            KnowledgePassage.kind == PassageKind.ALERT,
        )
    )
    if alert is None:
        return [], True
    if resources.qdrant is None or index.collection is None:
        return [], False
    collection = KnowledgeCollection(resources.qdrant, index.collection)
    source = KnowledgeSource.CHEAT_SHEETS
    try:
        cited = (
            await collection.close_to(alert.id, _CLOSE, source, alert.cites) if alert.cites else []
        )
        related = (
            await collection.close_to(alert.id, _CLOSE, source, None, index.min_score)
            if index.min_score is not None
            else []
        )
    except IndexUnavailableError as error:
        logger.warning(
            "Knowledge not searched", event_type="knowledge.unavailable", reason=str(error)
        )
        return [], False
    close = await _read(session, dict.fromkeys(i for i, _ in [*cited, *related]))
    fixes = [row for row in close if row.kind is PassageKind.FIX]
    named = {passage_id for passage_id, _ in cited}
    first = [row for row in fixes if row.id in named][:_CITED]
    rows = first + [row for row in fixes if row not in first]
    # A long document would take every place.
    documents: Counter[str] = Counter()
    found: _Found = []
    for row in rows:
        document = row.url.partition("#")[0]
        if documents[document] < _SAME_DOCUMENT:
            documents[document] += 1
            found.append((row, KnowledgeMatch.CITED if row.id in named else KnowledgeMatch.RELATED))
    return found[:_FIXES], True


def _out(found: _Found) -> list[PassageOut]:
    names = PassageOut.model_fields.keys() - {"match"}
    return [
        PassageOut(**{name: getattr(row, name) for name in names}, match=match)
        for row, match in found
    ]


# The tool of the agents


async def search(
    session: AsyncSession,
    project_id: UUID,  # noqa: ARG001 - Every tool is given it. These documents are public.
    query: KnowledgeQuery,
) -> KnowledgeFound:
    """Without another service: only what is about the weakness."""
    return await _answer(session, query, [], KnowledgeSearch.EXACT)


async def prepare(services: Services, query: KnowledgeQuery) -> Run[KnowledgeQuery, KnowledgeFound]:
    ids, how = await find(services, query.query, query.limit)

    async def run(
        session: AsyncSession,
        project_id: UUID,  # noqa: ARG001
        arguments: KnowledgeQuery,
    ) -> KnowledgeFound:
        return await _answer(session, arguments, ids, how)

    return run


async def find(services: Services, question: str, limit: int) -> tuple[list[UUID], KnowledgeSearch]:
    resources = services.resources
    async with resources.database.sessions() as session:
        index = await session.get(KnowledgeIndex, 1)
        model_id = await embedding_model(session)
    if index is None or index.collection is None or resources.qdrant is None:
        return [], KnowledgeSearch.EXACT
    collection = KnowledgeCollection(resources.qdrant, index.collection)
    vector = None
    # The vectors of two models cannot be compared.
    if model_id is not None and model_id == index.model_id:
        vector = await _embedded(services, question)
    try:
        if vector is not None:
            found = await collection.by_meaning(vector, limit)
            return [passage_id for passage_id, _ in found], KnowledgeSearch.MEANING
        found = await collection.by_words(question, limit)
        return [passage_id for passage_id, _ in found], KnowledgeSearch.WORDS
    except IndexUnavailableError as error:
        logger.warning(
            "Knowledge not searched", event_type="knowledge.unavailable", reason=str(error)
        )
        return [], KnowledgeSearch.EXACT


async def _embedded(services: Services, question: str) -> list[float] | None:
    """A question may describe a weakness of a project: it is confidential."""
    cloud = services.resources.settings.agent_cloud_confidential_data
    try:
        async with asyncio.timeout(_EMBEDDING_SECONDS):
            answer = await services.llm.embed([question], services.origin, local_only=not cloud)
        return answer.output[0]
    except (LlmError, TimeoutError) as error:
        logger.warning(
            "Question searched by its words",
            event_type="knowledge.not_embedded",
            reason=error.code.value if isinstance(error, LlmError) else "TIMEOUT",
        )
        return None


async def _answer(
    session: AsyncSession, query: KnowledgeQuery, ids: Sequence[UUID], how: KnowledgeSearch
) -> KnowledgeFound:
    weakness = [f"CWE-{query.cwe_id}"] if query.cwe_id else []
    exact = await _about(
        session, weakness, KnowledgePassage.kind != PassageKind.ALERT, limit=query.limit
    )
    # Half of the places for each, when both have something to say.
    room = max(query.limit - len(ids), (query.limit + 1) // 2) if ids else query.limit
    found = dict[UUID, tuple[KnowledgePassage, KnowledgeMatch]]()
    for row, match in [
        *_matched(exact[:room], KnowledgeMatch.SAME_CWE),
        *(
            (
                row,
                KnowledgeMatch.SAME_CWE
                if set(weakness) & set(row.refs)
                else KnowledgeMatch.RELATED,
            )
            for row in await _read(session, ids)
        ),
    ]:
        found.setdefault(row.id, (row, match))
    versions = {s.source: s.version for s in await session.scalars(select(KnowledgeSourceState))}
    return KnowledgeFound(
        items=[
            KnowledgeItem(
                id=row.id,
                source=row.source,
                version=versions.get(row.source, ""),
                title=row.title,
                section=" > ".join(row.headings),
                content=row.content,
                url=row.url,
                match=match,
            )
            for row, match in list(found.values())[: query.limit]
        ],
        search=how,
    )


def as_blocks(
    found: ToolResult[KnowledgeFound], references: Mapping[UUID, str] | None = None
) -> tuple[Block, ...]:
    """One each, so that the least useful ones go first. The workflow quotes them by their URL.

    `references`: how the model names them, when it has to.
    """
    named = references or {}
    return tuple(
        Block(
            BlockKind.DOCUMENT,
            ({"reference": named[item.id]} if item.id in named else {})
            | {
                "source": item.source.value,
                "title": item.title,
                "section": item.section,
                "content": item.content,
                "url": item.url,
                "match": item.match.value,
            },
            found.classification,
            found.tool,
            # For the logs: which one the model read.
            version=str(item.id),
            required=False,
            priority=-rank,
        )
        for rank, item in enumerate(found.data.items)
    )
