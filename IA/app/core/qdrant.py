from qdrant_client import AsyncQdrantClient

from app.core.config import Settings


def create_qdrant(settings: Settings) -> AsyncQdrantClient | None:
    """None until QDRANT_URL is set. Only the knowledge base needs it."""
    if settings.qdrant_url is None:
        return None
    key = settings.qdrant_api_key
    return AsyncQdrantClient(
        url=settings.qdrant_url,
        api_key=key.get_secret_value() if key else None,
        timeout=5,
        check_compatibility=False,  # It would call the server from the constructor.
    )
