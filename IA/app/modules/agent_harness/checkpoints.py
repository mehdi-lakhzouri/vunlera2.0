"""Where LangGraph writes the state of a run after each step. The worker only."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from uuid import UUID

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
from psycopg import AsyncConnection
from psycopg.errors import LockNotAvailable
from psycopg.rows import DictRow, dict_row

from app.core.config import Settings

_CONNECT_SECONDS = 5
# PostgreSQL notices within 15 seconds that the machine of a worker is gone.
_KEEPALIVE = "-c tcp_keepalives_idle=6 -c tcp_keepalives_interval=3 -c tcp_keepalives_count=3"
_LOCK = "SELECT pg_advisory_lock(hashtextextended('agent-run:' || %s, 0))"
# A worker frees its run a moment after it has written the end, or its question: the answer
# may already be there.
_LOCK_SECONDS = 5


@asynccontextmanager
async def open_saver(settings: Settings, run_id: UUID) -> AsyncGenerator[AsyncPostgresSaver | None]:
    """None: another worker has this run.

    The lock belongs to the connection that writes the checkpoints. A worker that dies loses
    both, and one that lost them cannot write any more.
    """
    connection = await AsyncConnection[DictRow].connect(
        str(settings.database_url),
        # What AsyncPostgresSaver asks for.
        autocommit=True,
        prepare_threshold=0,
        row_factory=dict_row,
        connect_timeout=_CONNECT_SECONDS,
        application_name="vunlera-ai-agent",
        options=f"-c search_path={settings.database_schema}"
        f" -c statement_timeout={settings.database_statement_timeout_ms}"
        f" -c lock_timeout={_LOCK_SECONDS}s {_KEEPALIVE}",
    )
    async with connection:
        try:
            await connection.execute(_LOCK, (str(run_id),))
        except LockNotAvailable:
            yield None
            return
        # None: only the plain types are read back, and no class named by the database.
        serializer = JsonPlusSerializer(allowed_msgpack_modules=None)
        yield AsyncPostgresSaver(connection, serde=serializer)
