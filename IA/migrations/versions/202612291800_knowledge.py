"""The knowledge base: passages of public documents, their sources, and the index of Qdrant

Three empty tables. An administrator fills them from the screens.

Revision ID: 0020_knowledge
Revises: 0019_agent_memories
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0020_knowledge"
down_revision: str | None = "0019_agent_memories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SOURCES = ("CHEAT_SHEETS", "CWE", "TOP_10", "API_TOP_10", "ZAP_ALERTS")
_SOURCE: sa.types.TypeEngine[str] = postgresql.ENUM(
    *_SOURCES, name="knowledge_source", create_type=False
)


def upgrade() -> None:
    op.execute(f"CREATE TYPE knowledge_source AS ENUM ({', '.join(f"'{s}'" for s in _SOURCES)})")
    op.create_table(
        "knowledge_passages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("source", _SOURCE, nullable=False),
        sa.Column(
            "kind",
            sa.Enum("FIX", "WEAKNESS", "RISK", "ALERT", name="knowledge_passage_kind"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("headings", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("refs", postgresql.ARRAY(sa.String(length=40)), nullable=False),
        sa.Column("broader", postgresql.ARRAY(sa.String(length=40)), nullable=False),
        sa.Column("cites", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_knowledge_passages")),
    )
    op.create_index(
        op.f("ix_knowledge_passages_refs"), "knowledge_passages", ["refs"], postgresql_using="gin"
    )
    op.create_table(
        "knowledge_sources",
        sa.Column("source", _SOURCE, nullable=False),
        sa.Column("version", sa.String(length=40), nullable=False),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("passages", sa.Integer(), nullable=False),
        sa.Column("added", sa.Integer(), nullable=False),
        sa.Column("removed", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("source", name=op.f("pk_knowledge_sources")),
    )
    op.create_table(
        "knowledge_index",
        sa.Column("id", sa.SmallInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("collection", sa.String(length=80), nullable=True),
        sa.Column("built_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("model_id", sa.Uuid(), nullable=True),
        sa.Column("min_score", sa.Float(), nullable=True),
        sa.Column("sync_id", sa.Uuid(), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("done", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("total", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("error", sa.String(length=500), nullable=True),
        sa.CheckConstraint("id = 1", name=op.f("ck_knowledge_index_single_row")),
        sa.CheckConstraint(
            "(collection IS NULL) = (built_at IS NULL)", name=op.f("ck_knowledge_index_built")
        ),
        sa.CheckConstraint("done >= 0 AND done <= total", name=op.f("ck_knowledge_index_progress")),
        sa.ForeignKeyConstraint(
            ["model_id"],
            ["ai_models.id"],
            name=op.f("fk_knowledge_index_model_id_ai_models"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_knowledge_index")),
    )


def downgrade() -> None:
    op.drop_table("knowledge_index")
    op.drop_table("knowledge_sources")
    op.drop_table("knowledge_passages")
    op.execute("DROP TYPE knowledge_passage_kind")
    op.execute("DROP TYPE knowledge_source")
