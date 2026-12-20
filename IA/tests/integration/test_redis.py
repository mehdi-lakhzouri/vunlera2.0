import pytest
from redis.exceptions import RedisError

from app.core.config import load_settings
from app.core.redis import create_redis


async def test_round_trip(settings):
    async with create_redis(settings) as redis:
        await redis.set("vunlera-ai:test", "é", ex=5)
        assert await redis.get("vunlera-ai:test") == "é"


async def test_an_unreachable_server_is_an_error():
    async with create_redis(load_settings(redis_url="redis://127.0.0.1:1/15")) as redis:
        with pytest.raises(RedisError):
            await redis.get("key")
