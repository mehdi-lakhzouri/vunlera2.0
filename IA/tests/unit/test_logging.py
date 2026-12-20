import io
import json
import logging

import pytest
from pydantic import SecretStr

from app.core.config import load_settings
from app.core.context import RequestContext, set_context
from app.core.logging import configure_logging, get_logger
from app.core.redaction import redact, redact_text


@pytest.fixture
def lines():
    stream = io.StringIO()
    configure_logging(load_settings(log_format="json", log_level="INFO"), stream)
    return lambda: [json.loads(line) for line in stream.getvalue().splitlines()]


def test_json_lines_use_the_field_names_of_backend_next(lines):
    set_context(RequestContext("request-1", "correlation-1"))
    get_logger("test").info("Hello", event_type="x.y", status_code=200)
    [line] = lines()
    timestamp = line.pop("timestamp")
    assert timestamp.endswith("Z")
    assert line == {
        "service": "vunlera-ai",
        "environment": "testing",
        "level": "info",
        "module": "test",
        "message": "Hello",
        "eventType": "x.y",
        "statusCode": 200,
        "requestId": "request-1",
        "correlationId": "correlation-1",
    }


def test_sensitive_values_never_reach_the_output(lines):
    log = get_logger("test")
    log.info(
        "x", password="pw-0", user={"accessToken": "pw-1", "name": "Ada"}, all=[{"otp": "pw-2"}]
    )
    logging.getLogger("library").warning("GET /x?token=%s", "pw-3")
    try:
        raise ConnectionError("postgresql://app:pw-4@db:5432/x")
    except ConnectionError:
        log.exception("Failed")
    first, second, third = lines()
    assert "pw-" not in json.dumps([first, second, third])
    assert first["user"]["name"] == "Ada"
    assert "ConnectionError" in third["exception"]


def test_redaction_leaves_the_original_untouched():
    original = {"secret": SecretStr("x"), "nested": {"otp": 123456}, "count": 2}
    assert redact(original) == {
        "secret": "[REDACTED]",
        "nested": {"otp": "[REDACTED]"},
        "count": 2,
    }
    assert original["nested"] == {"otp": 123456}


def test_token_counts_are_not_credentials():
    counts = {"max_output_tokens": 4000, "inputTokens": 12}
    assert redact(counts | {"access_tokens": ["x"]}) == counts | {"access_tokens": "[REDACTED]"}


@pytest.mark.parametrize(
    "text",
    [
        "Authorization: Bearer abc.def.ghi",
        "GET /reset?token=abc.def.ghi",
        "redis://:abc.def.ghi@cache:6379",
    ],
)
def test_credentials_inside_text_are_removed(text):
    assert "abc.def.ghi" not in redact_text(text)
