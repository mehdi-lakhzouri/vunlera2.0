"""Rebuilds the test database and empties the test Redis."""

import asyncio
from urllib.parse import urlsplit

import asyncpg
import pytest
import redis

from scripts.bootstrap_database import bootstrap
from tests.support.environment import (
    MIGRATION_ROLE,
    MIGRATION_URL,
    RUNTIME_ROLE,
    RUNTIME_URL,
    TEST_ADMIN_URL,
    TEST_REDIS_URL,
)


async def _rebuild_database() -> None:
    """A new database, with a table of backend-next in `public`."""
    parts = urlsplit(TEST_ADMIN_URL)
    name = parts.path.removeprefix("/")
    admin = await asyncpg.connect(parts._replace(path="/postgres").geturl(), timeout=5)
    await admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    for role in (RUNTIME_ROLE, MIGRATION_ROLE):
        await admin.execute(f'DROP ROLE IF EXISTS "{role}"')
    await admin.execute(f'CREATE DATABASE "{name}"')
    await admin.close()

    connection = await asyncpg.connect(TEST_ADMIN_URL, timeout=5)
    await connection.execute("CREATE TABLE public.users (id int PRIMARY KEY, email text)")
    await connection.execute("INSERT INTO public.users VALUES (1, 'a@b.c')")
    await connection.close()
    await bootstrap(TEST_ADMIN_URL, RUNTIME_URL, MIGRATION_URL, "ai")


@pytest.fixture(scope="session", autouse=True)
def services() -> None:
    asyncio.run(_rebuild_database())
    with redis.Redis.from_url(TEST_REDIS_URL) as client:
        client.flushdb()
