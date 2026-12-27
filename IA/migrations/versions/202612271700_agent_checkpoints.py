"""The tables where LangGraph keeps the state of the agent runs

What `AsyncPostgresSaver.setup()` of langgraph-checkpoint-postgres 3.3.0 ends with. It is
written here because the application cannot create a table. The indexes are not created
CONCURRENTLY: the tables are new, and a migration is one transaction.

An upgrade of LangGraph that changes them needs a new revision, which also adds its number to
`checkpoint_migrations`.

Revision ID: 0016_agent_checkpoints
Revises: 0015_agent_runs
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016_agent_checkpoints"
down_revision: str | None = "0015_agent_runs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The number of the last migration of the library that is included here.
_LAST = 9

_TABLES = (
    """CREATE TABLE checkpoints (
        thread_id TEXT NOT NULL,
        checkpoint_ns TEXT NOT NULL DEFAULT '',
        checkpoint_id TEXT NOT NULL,
        parent_checkpoint_id TEXT,
        type TEXT,
        checkpoint JSONB NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}',
        PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
    )""",
    """CREATE TABLE checkpoint_blobs (
        thread_id TEXT NOT NULL,
        checkpoint_ns TEXT NOT NULL DEFAULT '',
        channel TEXT NOT NULL,
        version TEXT NOT NULL,
        type TEXT NOT NULL,
        blob BYTEA,
        PRIMARY KEY (thread_id, checkpoint_ns, channel, version)
    )""",
    """CREATE TABLE checkpoint_writes (
        thread_id TEXT NOT NULL,
        checkpoint_ns TEXT NOT NULL DEFAULT '',
        checkpoint_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        idx INTEGER NOT NULL,
        channel TEXT NOT NULL,
        type TEXT,
        blob BYTEA NOT NULL,
        task_path TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
    )""",
)


def upgrade() -> None:
    for statement in _TABLES:
        op.execute(statement)
    for table in ("checkpoints", "checkpoint_blobs", "checkpoint_writes"):
        op.execute(f"CREATE INDEX {table}_thread_id_idx ON {table} (thread_id)")
    op.execute("CREATE TABLE checkpoint_migrations (v INTEGER PRIMARY KEY)")
    op.execute(f"INSERT INTO checkpoint_migrations SELECT generate_series(0, {_LAST})")


def downgrade() -> None:
    for table in (
        "checkpoint_migrations",
        "checkpoint_writes",
        "checkpoint_blobs",
        "checkpoints",
    ):
        op.execute(f"DROP TABLE {table}")
