"""Alembic environment. Sees one schema, so the IAM tables of backend-next in
`public` can neither be compared nor altered."""

import asyncio
import logging

from alembic import context
from sqlalchemy import Connection, text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

# Every module that defines tables is imported here, to register them on Base.
import app.ai.tables  # pyright: ignore[reportUnusedImport]
import app.integrations.zap.tables  # pyright: ignore[reportUnusedImport]
import app.modules.agent_harness.tables  # pyright: ignore[reportUnusedImport]
import app.modules.auth_profiles.tables  # pyright: ignore[reportUnusedImport]
import app.modules.findings.tables  # pyright: ignore[reportUnusedImport]
import app.modules.knowledge.tables  # pyright: ignore[reportUnusedImport]
import app.modules.memory.tables  # pyright: ignore[reportUnusedImport]
import app.modules.scans.tables  # pyright: ignore[reportUnusedImport]
import app.modules.tracing.tables  # pyright: ignore[reportUnusedImport]
import app.modules.validation.tables  # noqa: F401  # pyright: ignore[reportUnusedImport]
from app.core.config import load_migration_settings
from app.core.database import Base, async_url

_LOCK_ID = 7_310_442_001

logging.basicConfig(level=logging.WARNING, format="%(levelname)s [%(name)s] %(message)s")
logging.getLogger("alembic").setLevel(logging.INFO)

settings = load_migration_settings()


def _own_schema_only(name: str | None, kind: str, _parents: object) -> bool:
    # None is the default schema of the connection: the search path makes it ours.
    return kind != "schema" or name is None


def _run(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        compare_type=True,
        include_schemas=True,
        include_name=_own_schema_only,
    )
    with context.begin_transaction():
        # Two deployments starting together must not migrate at the same time.
        connection.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": _LOCK_ID})
        context.run_migrations()


async def _run_online() -> None:
    engine = create_async_engine(
        async_url(str(settings.database_migration_url)),
        poolclass=NullPool,
        connect_args={
            "server_settings": {
                "application_name": "vunlera-ai-migrations",
                "search_path": settings.database_schema,
                "lock_timeout": "10000",
            }
        },
    )
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    raise SystemExit("Offline mode is not supported: run the migrations against a database.")
asyncio.run(_run_online())
