"""Creates the schema and the two roles of this service. Safe to run again.

    uv run python -m scripts.bootstrap_database --docker-env ../docker/.env

Reads the names and passwords of the roles from DATABASE_URL (runtime: reads and
writes rows) and DATABASE_MIGRATION_URL (owns the schema). Connects as the
administrator found in --docker-env, or in DATABASE_ADMIN_URL.
"""

import argparse
import asyncio
import os
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

import asyncpg
from dotenv import dotenv_values

from app.core.config import ConfigurationError, load_migration_settings, load_settings


def _admin_url(docker_env: Path | None, target: str) -> str:
    if docker_env is None:
        if url := os.environ.get("DATABASE_ADMIN_URL"):
            return url
        raise ConfigurationError("Pass --docker-env or set DATABASE_ADMIN_URL.")
    values = dotenv_values(docker_env)
    user, password = values.get("POSTGRES_USER"), values.get("POSTGRES_PASSWORD")
    if not user or not password:
        raise ConfigurationError(f"POSTGRES_USER or POSTGRES_PASSWORD is missing in {docker_env}.")
    parts = urlsplit(target)
    credentials = f"{quote(user, safe='')}:{quote(password, safe='')}"
    return f"postgresql://{credentials}@{parts.hostname}:{parts.port or 5432}{parts.path}"


def _role(url: str, variable: str) -> tuple[str, str]:
    parts = urlsplit(url)
    if not parts.username or not parts.password:
        raise ConfigurationError(f"{variable} needs a user and a password.")
    return unquote(parts.username), unquote(parts.password)


async def _execute(connection: asyncpg.Connection, template: str, *values: str) -> None:
    """PostgreSQL itself quotes the identifiers (%I) and literals (%L)."""
    slots = ", ".join(f"${i}::text" for i in range(2, len(values) + 2))
    statement = await connection.fetchval(f"SELECT format($1, {slots})", template, *values)
    await connection.execute(statement)


async def _ensure_role(connection: asyncpg.Connection, name: str, password: str) -> None:
    existing = await connection.fetchrow(
        "SELECT rolsuper, rolcreaterole FROM pg_roles WHERE rolname = $1", name
    )
    if existing is None:
        await _execute(connection, "CREATE ROLE %I", name)
    elif existing["rolsuper"] or existing["rolcreaterole"]:
        # An administrator: the ALTER below would take its rights away.
        raise ConfigurationError(f'"{name}" is an administrator. Use a dedicated role name.')
    await _execute(
        connection,
        "ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
        " PASSWORD %L",
        name,
        password,
    )


_GRANTS = (
    "CREATE SCHEMA IF NOT EXISTS %1$I AUTHORIZATION %2$I",
    "GRANT USAGE ON SCHEMA %1$I TO %3$I",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %1$I TO %3$I",
    "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %1$I TO %3$I",
    "ALTER DEFAULT PRIVILEGES FOR ROLE %2$I IN SCHEMA %1$I"
    " GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %3$I",
    "ALTER DEFAULT PRIVILEGES FOR ROLE %2$I IN SCHEMA %1$I"
    " GRANT USAGE, SELECT ON SEQUENCES TO %3$I",
)

_FOREIGN_ACCESS = """
SELECT format('%I can access %I.%I', r.rolname, n.nspname, c.relname)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN pg_roles r
WHERE c.relkind IN ('r', 'p', 'v', 'm')
  AND n.nspname <> $1 AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
  AND r.rolname = ANY($2::text[])
  AND has_table_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
"""


async def bootstrap(admin_url: str, runtime_url: str, migration_url: str, schema: str) -> None:
    runtime, runtime_password = _role(runtime_url, "DATABASE_URL")
    migrator, migrator_password = _role(migration_url, "DATABASE_MIGRATION_URL")
    if runtime == migrator:
        raise ConfigurationError("DATABASE_URL and DATABASE_MIGRATION_URL need distinct users.")

    connection = await asyncpg.connect(admin_url, timeout=5)
    try:
        # All or nothing, the final check included.
        async with connection.transaction():
            await _ensure_role(connection, migrator, migrator_password)
            await _ensure_role(connection, runtime, runtime_password)
            for grant in _GRANTS:
                await _execute(connection, grant, schema, migrator, runtime)
            leaks = await connection.fetch(_FOREIGN_ACCESS, schema, [runtime, migrator])
            if leaks:
                found = "\n".join(f"- {row[0]}" for row in leaks)
                raise ConfigurationError(f"These roles reach tables of other services:\n{found}")
    finally:
        await connection.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Create the schema and roles of this service.")
    parser.add_argument("--docker-env", type=Path, help="file that holds POSTGRES_USER/PASSWORD")
    arguments = parser.parse_args()
    try:
        runtime_url = str(load_settings().database_url)
        migration = load_migration_settings()
        migration_url = str(migration.database_migration_url)
        admin_url = _admin_url(arguments.docker_env, migration_url)
        asyncio.run(bootstrap(admin_url, runtime_url, migration_url, migration.database_schema))
    except ConfigurationError as error:
        sys.exit(str(error))
    except (OSError, asyncpg.PostgresError) as error:
        sys.exit(f"PostgreSQL refused the operation: {type(error).__name__}: {error}")
    print(f'Schema "{migration.database_schema}" and its two roles are ready.')


if __name__ == "__main__":
    main()
