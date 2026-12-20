import asyncpg
import pytest
from fastapi import FastAPI
from sqlalchemy import text

from app.core.config import ConfigurationError
from app.core.database import Database, SessionDep
from scripts.bootstrap_database import bootstrap
from tests.support.environment import MIGRATION_URL, RUNTIME_URL, TEST_ADMIN_URL
from tests.support.processes import ROOT, run

ALEMBIC = ("alembic", "-c", str(ROOT / "alembic.ini"))


async def query(url: str, sql: str) -> list[asyncpg.Record]:
    connection = await asyncpg.connect(url, timeout=5)
    try:
        return await connection.fetch(sql)
    finally:
        await connection.close()


async def test_migrations_go_up_down_and_up_again():
    for command in ("upgrade head", "check", "downgrade base", "upgrade head"):
        result = run(*ALEMBIC, *command.split())
        assert result.returncode == 0, result.stdout + result.stderr

    rows = await query(
        TEST_ADMIN_URL,
        "SELECT schemaname, tableowner FROM pg_tables WHERE tablename LIKE 'alembic%'",
    )
    assert [tuple(row) for row in rows] == [("ai", "vunlera_ai_test_migrator")]
    # backend-next's table is still there, and `alembic check` did not want it gone.
    assert len(await query(TEST_ADMIN_URL, "SELECT * FROM public.users")) == 1


def test_migrations_need_their_own_credentials():
    result = run(*ALEMBIC, "upgrade", "head", DATABASE_MIGRATION_URL="")
    assert result.returncode != 0
    assert "DATABASE_MIGRATION_URL" in result.stderr


@pytest.mark.parametrize("url", [RUNTIME_URL, MIGRATION_URL], ids=["runtime", "migrator"])
@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM public.users",
        "DELETE FROM public.users",
        "DROP TABLE public.users",
        "CREATE TABLE public.intruder (id int)",
        "CREATE SCHEMA other",
        "CREATE ROLE other",
    ],
)
async def test_no_role_reaches_the_tables_of_backend_next(url, sql):
    with pytest.raises(asyncpg.InsufficientPrivilegeError):
        await query(url, sql)


async def test_the_runtime_role_handles_rows_but_not_tables():
    await query(
        MIGRATION_URL, "CREATE TABLE ai.sample (id int GENERATED ALWAYS AS IDENTITY, n int)"
    )
    try:
        await query(RUNTIME_URL, "INSERT INTO ai.sample (n) VALUES (1)")
        await query(RUNTIME_URL, "UPDATE ai.sample SET n = 2")
        assert len(await query(RUNTIME_URL, "SELECT * FROM ai.sample")) == 1
        for sql in ("CREATE TABLE ai.other (id int)", "DROP TABLE ai.sample"):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await query(RUNTIME_URL, sql)
    finally:
        await query(MIGRATION_URL, "DROP TABLE ai.sample")


async def test_sessions_work_in_the_schema_of_the_service(settings):
    database = Database(settings)
    try:
        async with database.sessions.begin() as session:
            result = await session.execute(
                text("SELECT current_schema(), current_setting('statement_timeout')")
            )
            assert tuple(result.one()) == ("ai", "15s")
    finally:
        await database.close()


async def test_a_request_is_one_transaction(app: FastAPI, client):
    @app.post("/numbers/{number}")
    async def add(number: int, session: SessionDep, times: int = 1, fail: bool = False) -> None:
        for _ in range(times):
            await session.execute(text("INSERT INTO sample VALUES (:n)"), {"n": number})
        if fail:
            raise RuntimeError("after the insert")

    # Duplicates are only found at commit.
    await query(
        MIGRATION_URL, "CREATE TABLE ai.sample (n int UNIQUE DEFERRABLE INITIALLY DEFERRED)"
    )
    try:
        assert (await client.post("/numbers/1")).status_code == 200
        assert (await client.post("/numbers/2?fail=true")).status_code == 500
        assert (await client.post("/numbers/3?times=2")).status_code == 500
        assert [row["n"] for row in await query(RUNTIME_URL, "SELECT n FROM ai.sample")] == [1]
    finally:
        await query(MIGRATION_URL, "DROP TABLE ai.sample")


async def test_the_bootstrap_can_run_again():
    await bootstrap(TEST_ADMIN_URL, RUNTIME_URL, MIGRATION_URL, "ai")


async def test_the_bootstrap_never_touches_an_administrator():
    with pytest.raises(ConfigurationError, match="administrator"):
        await bootstrap(TEST_ADMIN_URL, RUNTIME_URL, TEST_ADMIN_URL, "ai")
    [row] = await query(
        TEST_ADMIN_URL, "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"
    )
    assert row["rolsuper"]


async def test_the_bootstrap_refuses_roles_that_reach_other_tables():
    await query(TEST_ADMIN_URL, "GRANT SELECT ON public.users TO PUBLIC")
    try:
        with pytest.raises(ConfigurationError, match=r"public\.users"):
            await bootstrap(TEST_ADMIN_URL, RUNTIME_URL, MIGRATION_URL, "ai")
    finally:
        await query(TEST_ADMIN_URL, "REVOKE SELECT ON public.users FROM PUBLIC")
