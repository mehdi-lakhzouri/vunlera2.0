from redis.asyncio import Redis

from app.core.config import Settings


def create_redis(settings: Settings) -> Redis:
    """Fails quickly when Redis is down: requests are refused, they do not hang."""
    return Redis.from_url(
        str(settings.redis_url),
        decode_responses=True,
        socket_connect_timeout=5,
        socket_timeout=3,
        health_check_interval=30,
        client_name="vunlera-ai",
    )
