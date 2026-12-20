import os
from collections.abc import AsyncIterator, Iterator
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi import FastAPI

from app.core.config import MigrationSettings, Settings, get_settings, load_settings
from app.core.context import set_context
from app.main import create_app, lifespan
from tests.support.environment import TEST_ADMIN_URL, TEST_ENV, TEST_REDIS_URL

if not (urlsplit(TEST_ADMIN_URL).path.endswith("_test") and TEST_REDIS_URL.endswith("/15")):
    pytest.exit("Refusing to run: TEST_DATABASE_URL must end in _test and TEST_REDIS_URL in /15.")

# Before any test module is imported: the Celery application reads its settings at
# import. Tests never depend on a developer's .env file.
for _settings_type in (Settings, MigrationSettings):
    _settings_type.model_config["env_file"] = None
    for _name in _settings_type.model_fields:
        os.environ.pop(_name.upper(), None)
os.environ.update(TEST_ENV)
get_settings.cache_clear()


@pytest.fixture(autouse=True)
def _no_leftover_context() -> Iterator[None]:
    set_context(None)
    yield
    set_context(None)


@pytest.fixture
def settings() -> Settings:
    return load_settings()


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    """The whole application, with its startup and shutdown, without a socket."""
    transport = httpx.ASGITransport(app=app)
    async with lifespan(app), httpx.AsyncClient(transport=transport, base_url="http://ia") as http:
        yield http
