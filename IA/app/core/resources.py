"""Connections opened at startup, closed at shutdown, shared through app.state."""

import asyncio
from collections.abc import Awaitable
from dataclasses import dataclass
from typing import Annotated, Literal, Self

from fastapi import Depends, Request
from qdrant_client import AsyncQdrantClient
from redis.asyncio import Redis

from app.ai.providers import client as llm_client
from app.core.config import Settings
from app.core.database import Database
from app.core.logging import get_logger
from app.core.qdrant import create_qdrant
from app.core.redis import create_redis

logger = get_logger(__name__)

PROBE_TIMEOUT_SECONDS = 3

DependencyStatus = Literal["up", "down"]
REQUIRED_DEPENDENCIES = frozenset({"database", "redis"})


@dataclass(frozen=True, slots=True)
class Resources:
    settings: Settings
    database: Database
    redis: Redis
    qdrant: AsyncQdrantClient | None

    @classmethod
    def create(cls, settings: Settings) -> Self:
        """Opens nothing yet: every client connects on first use."""
        return cls(settings, Database(settings), create_redis(settings), create_qdrant(settings))

    async def check(self) -> dict[str, DependencyStatus]:
        probes: dict[str, Awaitable[object]] = {
            "database": self.database.ping(),
            "redis": self.redis.ping(),
        }
        if self.qdrant is not None:
            probes["qdrant"] = self.qdrant.get_collections()
        results = await asyncio.gather(*(_probe(n, p) for n, p in probes.items()))
        return dict(zip(probes, results, strict=True))

    async def close(self) -> None:
        closing = [self.redis.aclose(), self.database.close(), llm_client.close()]
        if self.qdrant is not None:
            closing.append(self.qdrant.close())
        for failure in await asyncio.gather(*closing, return_exceptions=True):
            if isinstance(failure, BaseException):
                logger.warning(
                    "A connection did not close cleanly",
                    event_type="app.shutdown_error",
                    exc_info=failure,
                )


async def _probe(name: str, probe: Awaitable[object]) -> DependencyStatus:
    try:
        async with asyncio.timeout(PROBE_TIMEOUT_SECONDS):
            await probe
    except Exception as exc:
        # The reason goes to the logs only: it may name hosts.
        logger.warning(
            "Dependency is unreachable",
            event_type="dependency.unreachable",
            dependency=name,
            reason=f"{type(exc).__name__}: {exc}",
        )
        return "down"
    return "up"


def is_ready(statuses: dict[str, DependencyStatus]) -> bool:
    return all(statuses.get(name) == "up" for name in REQUIRED_DEPENDENCIES)


def get_resources(request: Request) -> Resources:
    return request.app.state.resources


ResourcesDep = Annotated[Resources, Depends(get_resources)]
