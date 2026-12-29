"""Which addresses the engine calls as an Ollama server."""

import pytest

from app.core.config import Environment, load_settings
from app.core.exceptions import AppError
from app.modules.ai_settings.ollama_address import ollama_origin

SETTINGS = load_settings()


@pytest.mark.parametrize(
    ("address", "origin"),
    [
        ("http://127.0.0.1", "http://127.0.0.1:11434"),
        ("http://127.0.0.1:11434/v1", "http://127.0.0.1:11434"),
        ("http://LOCALHOST/", "http://localhost:11434"),
        ("http://192.168.1.20", "http://192.168.1.20:11434"),
        ("https://10.0.0.5", "https://10.0.0.5:11434"),
        ("http://[::1]", "http://[::1]:11434"),
        ("http://host.docker.internal", "http://host.docker.internal:11434"),
    ],
)
def test_a_local_server_is_accepted(address, origin):
    assert ollama_origin(address, SETTINGS, port=11434) == origin


@pytest.mark.parametrize(
    "address",
    [
        "",
        "127.0.0.1",
        "ftp://127.0.0.1",
        "http://user:secret@127.0.0.1",
        "http://127.0.0.1?x=1",
        "http://127.0.0.1#x",
        "http://127.0.0.1/api",
        "http://127.0.0.1:",
        "http://127.0.0.1:99999",
        "http://127.0.0.1:11435",  # not the port of the other field
        "http://127.0.0.1\n",
        "http://0.0.0.0",
        # The metadata servers of the clouds.
        "http://169.254.169.254",
        "http://[::ffff:169.254.169.254]",
        "http://[fe80::1]",
        # Not local, and nobody approved them.
        "http://8.8.8.8",
        "http://ollama.example.com",
        # Other spellings of an address, that a resolver may understand.
        "http://2130706433",
        "http://127.1",
    ],
)
def test_another_address_is_refused(address):
    with pytest.raises(AppError):
        ollama_origin(address, SETTINGS, port=11434)


def test_an_approved_server_is_accepted_everywhere_with_https():
    settings = load_settings(ollama_allowed_hosts="Ollama.Example.com, 10.0.0.5")
    production = settings.model_copy(update={"app_env": Environment.PRODUCTION})
    expected = "https://ollama.example.com:443"
    for each in (settings, production):
        assert ollama_origin("https://ollama.example.com", each, port=443) == expected
    for refused in ("http://ollama.example.com", "https://127.0.0.1", "https://10.0.0.6"):
        with pytest.raises(AppError):
            ollama_origin(refused, production, port=443)
