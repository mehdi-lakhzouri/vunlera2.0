"""Application factory and entry point: `uv run python -m app.main`."""

import asyncio
import sys
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI

from app import __version__
from app.ai.providers import client as llm_client
from app.api.v1.router import api_router
from app.core.banner import print_banner
from app.core.config import ConfigurationError, Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import register_middleware
from app.core.resources import Resources
from app.modules.mcp.addresses import server_urls

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    settings: Settings = app.state.settings
    resources = Resources.create(settings)
    app.state.resources = resources
    # In the background: the service is ready before LiteLLM is.
    preloading = asyncio.create_task(llm_client.preload())
    try:
        # A missing dependency does not stop the process: /health/ready reports it
        # and the clients reconnect on their own.
        statuses = await resources.check()
        if settings.is_development and settings.log_format == "console":
            print_banner(settings, statuses)
        logger.info(
            "Vunlera Security & AI Engine started",
            event_type="app.started",
            version=__version__,
            port=settings.app_port,
            dependencies=statuses,
        )
        yield
    finally:
        await preloading
        await resources.close()
        logger.info("Vunlera Security & AI Engine stopped", event_type="app.stopped")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings)
    docs = settings.swagger_enabled
    app = FastAPI(
        title="Vunlera Security & AI Engine",
        description="Internal API, called by backend-next. Responses use `{ data, meta, error }`.",
        version=__version__,
        docs_url="/api/docs" if docs else None,
        openapi_url="/api/openapi.json" if docs else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    register_middleware(app, settings)
    register_exception_handlers(app)
    app.include_router(api_router)
    return app


def main() -> None:
    try:
        settings = get_settings()
        server_urls(settings)
    except ConfigurationError as error:
        sys.exit(str(error))
    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host=settings.app_host,
        port=settings.app_port,
        reload=settings.app_reload,
        reload_dirs=["app"] if settings.app_reload else None,
        log_config=None,
        access_log=False,
        server_header=False,
        timeout_graceful_shutdown=settings.shutdown_timeout_seconds,
    )


if __name__ == "__main__":
    main()
