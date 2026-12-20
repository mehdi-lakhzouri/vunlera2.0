import pytest
from pydantic import SecretStr

from app.ai.credentials import CredentialCipher
from app.ai.errors import LlmError
from app.ai.guardrails.redaction import redact_prompt
from app.core.config import ConfigurationError, load_settings
from tests.support.environment import ENCRYPTION_KEY

OTHER_KEY = "b3RoZXItdGVzdC1rZXktb2YtdGhpcnR5LXR3by1ieXQ="


def test_a_key_is_only_readable_with_the_encryption_key():
    cipher = CredentialCipher(SecretStr(ENCRYPTION_KEY))
    first, second = (cipher.encrypt(SecretStr("sk-secret")) for _ in range(2))
    assert first != second
    assert "sk-secret" not in first
    assert cipher.decrypt(first).get_secret_value() == "sk-secret"
    for wrong in (first[:-4] + "AAA=", "garbage"):
        with pytest.raises(LlmError):
            cipher.decrypt(wrong)
    with pytest.raises(LlmError):
        CredentialCipher(SecretStr(OTHER_KEY)).decrypt(first)


@pytest.mark.parametrize("key", ["", "short", "é" * 44, "A" * 44 + "!"])
def test_the_encryption_key_is_validated(monkeypatch, key):
    monkeypatch.setenv("CREDENTIAL_ENCRYPTION_KEY", key)
    with pytest.raises(ConfigurationError, match="CREDENTIAL_ENCRYPTION_KEY"):
        load_settings()


@pytest.mark.parametrize(
    ("text", "secret"),
    [
        ("Cookie: session=abc123; theme=dark", "abc123"),
        ("X-Api-Key: 12345", "12345"),
        ('{"password": "a\\"b c", "user": "x"}', "b c"),
        ("token eyJhbGciOi.eyJzdWIiOi.c2lnbmF0 here", "eyJzdWIiOi"),
        ("key sk-proj-abcdefghijklmnop1234", "abcdefghijklmnop"),
        ("aws AKIAIOSFODNN7EXAMPLE", "IOSFODNN7"),
        ("write to jane.doe@corp.example now", "jane.doe"),
        ("-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----", "MIIE"),
        ("postgresql://app:hunter2@db/x", "hunter2"),
    ],
)
def test_secrets_are_hidden(text, secret):
    assert secret not in redact_prompt(text)


def test_the_rest_of_the_evidence_stays():
    text = "GET https://shop.example/item?id=1' OR 1=1-- from 10.0.0.5 returned 500"
    assert redact_prompt(text) == text
    assert redact_prompt('{"password": "x", "user": "bob"}').endswith('"user": "bob"}')
