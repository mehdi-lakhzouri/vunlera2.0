"""Authenticated encryption of the provider API keys.

The encryption key lives in the environment, so a copy of the database is not enough
to use them.
"""

from cryptography.fernet import Fernet, InvalidToken
from pydantic import SecretStr

from app.ai.errors import LlmError, LlmErrorCode


class CredentialCipher:
    def __init__(self, key: SecretStr) -> None:
        self._fernet = Fernet(key.get_secret_value())

    def encrypt(self, secret: SecretStr) -> str:
        return self._fernet.encrypt(secret.get_secret_value().encode()).decode()

    def decrypt(self, ciphertext: str) -> SecretStr:
        try:
            return SecretStr(self._fernet.decrypt(ciphertext).decode())
        except InvalidToken:
            raise LlmError(
                LlmErrorCode.NOT_CONFIGURED,
                "The stored API key cannot be decrypted: enter it again.",
            ) from None
