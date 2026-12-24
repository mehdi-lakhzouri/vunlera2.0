"""Asynchronous SQLAlchemy, confined to the schema this service owns."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import MetaData, make_url, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import Settings
from app.core.exceptions import conflict


class Base(DeclarativeBase):
    """Parent of every Python-owned table. The search path selects the schema."""

    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


def async_url(url: str) -> str:
    """Accepts the plain `postgresql://` URL that Prisma uses too."""
    return make_url(url).set(drivername="postgresql+asyncpg").render_as_string(hide_password=False)


class Database:
    def __init__(self, settings: Settings) -> None:
        self.engine: AsyncEngine = create_async_engine(
            async_url(str(settings.database_url)),
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_pre_ping=True,
            hide_parameters=True,
            connect_args={
                "timeout": 5,
                "server_settings": {
                    "application_name": "vunlera-ai",
                    "search_path": settings.database_schema,
                    "statement_timeout": str(settings.database_statement_timeout_ms),
                },
            },
        )
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)

    async def ping(self) -> None:
        async with self.engine.connect() as connection:
            await connection.execute(text("SELECT 1"))

    async def close(self) -> None:
        await self.engine.dispose()


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    """One transaction per request: committed on success, rolled back on error."""
    database: Database = request.app.state.resources.database
    async with database.sessions.begin() as session:
        yield session


# "function": the commit happens before the response is sent. By default FastAPI would
# answer first, and report a success even when the commit fails.
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]


async def save(session: AsyncSession, duplicate: str) -> None:
    """The unique constraints decide, so two parallel requests cannot both win."""
    try:
        await session.flush()
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise conflict(duplicate) from None
        raise
