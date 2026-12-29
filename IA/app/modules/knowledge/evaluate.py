"""Measures the search on questions whose answer is known. It changes nothing.

uv run python -m app.modules.knowledge.evaluate

Run it after another embedding model built the index.
"""

import asyncio
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from statistics import mean
from typing import Annotated, Self
from uuid import UUID

import yaml
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.errors import LlmError
from app.ai.service import LlmService, Origin
from app.core.config import ConfigurationError, load_settings
from app.core.credentials import CredentialCipher
from app.core.logging import configure_logging
from app.core.resources import Resources
from app.modules.knowledge.enums import KnowledgeSource
from app.modules.knowledge.index import IndexUnavailableError, KnowledgeCollection
from app.modules.knowledge.sync import embedding_model
from app.modules.knowledge.tables import KnowledgeIndex, KnowledgePassage

QUESTIONS = Path(__file__).parents[3] / "resources" / "knowledge" / "questions.yaml"
_DEPTH = 30
_TOP = 5


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    # One of both.
    alert: str | None = None
    ask: str | None = None
    expected: Annotated[list[str], Field(min_length=1)]
    held_out: bool = False

    @model_validator(mode="after")
    def _asks_one_thing(self) -> Self:
        if (self.alert is None) == (self.ask is None):
            raise ValueError("Give an alert or a question")
        return self


@dataclass(frozen=True, slots=True)
class Rank:
    search: str
    held_out: bool
    # Of the first passage that answers, from 1. None: it is not among the first ones.
    position: int | None


def load_questions(path: Path = QUESTIONS) -> list[Question]:
    return TypeAdapter(list[Question]).validate_python(yaml.safe_load(path.read_text("utf-8")))


def document_name(url: str) -> str:
    """The end of the address of a document, as the questions write it."""
    last = url.partition("#")[0].rstrip("/").rpartition("/")[2]
    return last.removesuffix(".html").removesuffix("_Cheat_Sheet")


def report(ranks: Sequence[Rank]) -> list[str]:
    lines = [f"{'Search':<24}{'Questions':<12}{'recall@5':<10}MRR"]
    for search in dict.fromkeys(rank.search for rank in ranks):
        for held_out in (False, True):
            found = [r.position for r in ranks if (r.search, r.held_out) == (search, held_out)]
            if not found:
                continue
            recall = mean(bool(p and p <= _TOP) for p in found)
            reciprocal = mean(1 / p if p else 0 for p in found)
            count = f"{len(found)}{' held out' if held_out else ''}"
            lines.append(f"{search:<24}{count:<12}{recall:<10.2f}{reciprocal:.2f}")
    return lines


async def evaluate(resources: Resources, questions: Sequence[Question]) -> list[Rank]:
    async with resources.database.sessions() as session:
        index = await session.get(KnowledgeIndex, 1)
        if index is None or index.collection is None or resources.qdrant is None:
            sys.exit("There is nothing to measure. Update the knowledge first.")
        if index.model_id != await embedding_model(session):
            sys.exit("The embedding model is not the one of the index. Update the knowledge first.")
        names, alerts = await _known(session)
    if unknown := {name for q in questions for name in q.expected} - set(names.values()):
        sys.exit(f"These documents are not in the knowledge: {', '.join(sorted(unknown))}")
    collection = KnowledgeCollection(resources.qdrant, index.collection)
    key = resources.settings.credential_encryption_key
    llm = LlmService(resources.database, CredentialCipher(key))
    asked = [question.ask for question in questions if question.ask]
    vectors = dict(zip(asked, (await llm.embed(asked, Origin())).output, strict=True))

    ranks: list[Rank] = []
    for question in questions:
        found: dict[str, list[tuple[UUID, float]]] = {}
        if question.ask:
            found["Question, by meaning"] = await collection.by_meaning(
                vectors[question.ask], _DEPTH
            )
            found["Question, by words"] = await collection.by_words(question.ask, _DEPTH)
        elif alert := alerts.get(f"ZAP-{question.alert}"):
            found["Alert, by meaning"] = await collection.close_to(
                alert, _DEPTH, KnowledgeSource.CHEAT_SHEETS
            )
        else:
            print(f"Skipped: ZAP has no alert {question.alert} here.")
        for search, passages in found.items():
            positions = (
                position
                for position, (passage_id, _) in enumerate(passages, 1)
                if names.get(passage_id) in question.expected
            )
            ranks.append(Rank(search, question.held_out, next(positions, None)))
    return ranks


async def _known(session: AsyncSession) -> tuple[dict[UUID, str], dict[str, UUID]]:
    """The document of each passage, and the passage of each alert."""
    names: dict[UUID, str] = {}
    alerts: dict[str, UUID] = {}
    rows = await session.execute(
        select(
            KnowledgePassage.id,
            KnowledgePassage.source,
            KnowledgePassage.url,
            KnowledgePassage.refs,
        )
    )
    for passage_id, source, url, refs in rows:
        if source is KnowledgeSource.ZAP_ALERTS:
            alerts[refs[0]] = passage_id
        else:
            names[passage_id] = document_name(url)
    return names, alerts


async def _run() -> list[Rank]:
    settings = load_settings()
    configure_logging(settings)
    resources = Resources.create(settings)
    try:
        return await evaluate(resources, load_questions())
    finally:
        await resources.close()


def main() -> None:
    try:
        ranks = asyncio.run(_run())
    except ConfigurationError as error:
        sys.exit(str(error))
    except LlmError as error:
        sys.exit(f"The embedding model failed: {error.message}")
    except IndexUnavailableError:
        sys.exit("Qdrant does not answer.")
    except (OSError, DBAPIError) as error:
        sys.exit(f"The database refused: {type(error).__name__}. Are the migrations applied?")
    print("\n".join(report(ranks)))


if __name__ == "__main__":
    main()
