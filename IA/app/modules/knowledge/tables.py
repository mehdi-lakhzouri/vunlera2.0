from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.knowledge.enums import KnowledgeSource, PassageKind

_TIMESTAMP = DateTime(timezone=True)
_SOURCE = Enum(KnowledgeSource, name="knowledge_source")
_REFERENCES = ARRAY(String(40))


class KnowledgePassage(Base):
    """An extract of a public document. Qdrant only knows its identifier and its meaning."""

    __tablename__ = "knowledge_passages"
    __table_args__ = (Index(None, "refs", postgresql_using="gin"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    source: Mapped[KnowledgeSource] = mapped_column(_SOURCE)
    kind: Mapped[PassageKind] = mapped_column(Enum(PassageKind, name="knowledge_passage_kind"))
    # The order of the documents, and of what they say.
    position: Mapped[int]
    title: Mapped[str] = mapped_column(Text)
    headings: Mapped[list[str]] = mapped_column(ARRAY(Text))
    content: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(String(64))
    # What it is about, such as CWE-89 or A05:2025.
    refs: Mapped[list[str]] = mapped_column(_REFERENCES)
    # The weaknesses that this one is a case of.
    broader: Mapped[list[str]] = mapped_column(_REFERENCES)
    # The documents that it names as its references.
    cites: Mapped[list[str]] = mapped_column(ARRAY(Text))


class KnowledgeSourceState(Base):
    """What the last synchronization read of a source."""

    __tablename__ = "knowledge_sources"

    source: Mapped[KnowledgeSource] = mapped_column(_SOURCE, primary_key=True)
    # A commit, or the number of the publisher.
    version: Mapped[str] = mapped_column(String(40))
    synced_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    passages: Mapped[int]
    added: Mapped[int]
    removed: Mapped[int]


class KnowledgeIndex(Base):
    """The one index, and the last synchronization. No row: nobody ever asked for it."""

    __tablename__ = "knowledge_index"
    __table_args__ = (
        CheckConstraint("id = 1", "single_row"),
        CheckConstraint("(collection IS NULL) = (built_at IS NULL)", "built"),
        CheckConstraint("done >= 0 AND done <= total", "progress"),
    )

    id: Mapped[int] = mapped_column(
        SmallInteger, primary_key=True, autoincrement=False, server_default=text("1")
    )
    # In Qdrant. It changes with the passages, in the same transaction.
    collection: Mapped[str | None] = mapped_column(String(80))
    built_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    # The only model that can question this index.
    model_id: Mapped[UUID | None] = mapped_column(ForeignKey("ai_models.id", ondelete="SET NULL"))
    # Below, a passage is not close enough to an alert to be shown. NULL: it is not known.
    min_score: Mapped[float | None]

    # The last synchronization. A worker that holds another identifier has to stop.
    sync_id: Mapped[UUID]
    requested_at: Mapped[datetime] = mapped_column(_TIMESTAMP)
    requested_by: Mapped[UUID]
    # NULL: it still waits for a worker.
    heartbeat_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    finished_at: Mapped[datetime | None] = mapped_column(_TIMESTAMP)
    done: Mapped[int] = mapped_column(server_default=text("0"))
    total: Mapped[int] = mapped_column(server_default=text("0"))
    # Shown to administrators.
    error: Mapped[str | None] = mapped_column(String(500))
