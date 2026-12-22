"""Authenticated encryption of the credentials of external services.

The encryption key lives in the environment, so a copy of the database is not enough
to use them.
"""

from typing import Annotated

from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends
from pydantic import SecretStr

from app.core.resources import ResourcesDep


class CredentialError(Exception):
    """A stored credential cannot be decrypted: the encryption key has changed."""


class CredentialCipher:
    def __init__(self, key: SecretStr) -> None:
        self._fernet = Fernet(key.get_secret_value())

    def encrypt(self, secret: SecretStr) -> str:
        return self._fernet.encrypt(secret.get_secret_value().encode()).decode()

    def decrypt(self, ciphertext: str) -> SecretStr:
        try:
            return SecretStr(self._fernet.decrypt(ciphertext).decode())
        except InvalidToken:
            raise CredentialError from None


def _get_cipher(resources: ResourcesDep) -> CredentialCipher:
    return CredentialCipher(resources.settings.credential_encryption_key)


CipherDep = Annotated[CredentialCipher, Depends(_get_cipher)]
