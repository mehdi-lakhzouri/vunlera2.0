import io

from rich.console import Console

from app.core.banner import print_banner
from app.core.config import load_settings


def render(statuses, **overrides) -> str:
    output = io.StringIO()
    print_banner(load_settings(**overrides), statuses, Console(file=output, width=100))
    return output.getvalue()


def test_the_banner_shows_the_essentials():
    text = render({"database": "up", "redis": "down"}, app_port=8123)
    for expected in (
        "Vunlera Security & AI Engine 0.1.0",
        "testing",
        "http://127.0.0.1:8123/api/v1",
        "http://127.0.0.1:8123/api/docs",
    ):
        assert expected in text
    assert "connected" in next(line for line in text.splitlines() if "PostgreSQL" in line)
    assert "unreachable" in next(line for line in text.splitlines() if "Redis" in line)
    assert text.isascii()


def test_swagger_is_absent_when_disabled():
    text = render({"database": "up", "redis": "up"}, swagger_enabled=False, app_host="0.0.0.0")
    assert "Swagger" not in text
    assert "http://localhost:8000/api/v1" in text
