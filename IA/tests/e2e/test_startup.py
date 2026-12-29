"""The real entry point, in its own process."""

import json
import signal
import sys

import httpx
import pytest

from tests.support.processes import free_port, run, running, wait_until

PRODUCTION = {
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql://vunlera_ai:S7rongPassw0rd@127.0.0.1:1/vunlera",
    "REDIS_URL": "redis://:S7rongPassw0rd@127.0.0.1:1/2",
    "SERVICE_AUTH_SECRET": "k" * 48,
}


def wait_for_api(url: str, log, process) -> None:
    def answers() -> bool:
        assert process.poll() is None, "the API has stopped"
        try:
            return httpx.get(f"{url}/api/v1/health/live").status_code == 200
        except httpx.TransportError:
            return False

    try:
        wait_until(answers, "the API")
    except AssertionError as error:
        raise AssertionError(log.read_text("utf-8")) from error


def test_development(tmp_path):
    log, port = tmp_path / "api.log", free_port()
    url = f"http://127.0.0.1:{port}"
    with running(log, "app.main", APP_ENV="development", APP_PORT=str(port)) as process:
        wait_for_api(url, log, process)
        assert httpx.get(f"{url}/api/v1/health/ready").status_code == 200
        assert httpx.get(f"{url}/api/docs").status_code == 200
    output = log.read_text("utf-8")
    assert "Vunlera Security & AI Engine 0.1.0" in output
    assert f"{url}/api/docs" in output
    assert output.count("connected") == 2


def test_production(tmp_path):
    log, port = tmp_path / "api.log", free_port()
    url = f"http://127.0.0.1:{port}"
    with running(log, "app.main", **PRODUCTION, APP_PORT=str(port)) as process:
        wait_for_api(url, log, process)
        # Alive, but not ready: nothing listens on these addresses.
        assert httpx.get(f"{url}/api/v1/health/ready").status_code == 503
        assert httpx.get(f"{url}/api/docs").status_code == 404
        assert httpx.get(f"{url}/api/openapi.json").status_code == 404
        if sys.platform != "win32":  # Windows has no SIGTERM to catch.
            process.send_signal(signal.SIGTERM)
            process.wait(15)
    output = log.read_text("utf-8")
    lines = [json.loads(line) for line in output.splitlines()]  # JSON only, no banner.
    kinds = [line.get("eventType") for line in lines]
    assert "app.started" in kinds
    if sys.platform != "win32":
        assert kinds.count("app.stopped") == 1
    assert "S7rongPassw0rd" not in output


@pytest.mark.parametrize(
    ("env", "variable"),
    [
        ({"SERVICE_AUTH_SECRET": ""}, "SERVICE_AUTH_SECRET"),
        (PRODUCTION | {"REDIS_URL": "redis://cache:6379/2"}, "REDIS_URL"),
        ({"MCP_SERVER_URLS": "unknown=https://docs.internal/mcp"}, "MCP_SERVER_URLS"),
    ],
)
def test_an_invalid_setup_stops_the_api_with_a_clear_message(env, variable):
    result = run("app.main", **env)
    assert result.returncode == 1
    assert result.stderr.startswith("Invalid environment configuration:")
    assert variable in result.stderr
    assert "Traceback" not in result.stderr
