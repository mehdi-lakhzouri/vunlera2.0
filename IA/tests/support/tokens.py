import time
from typing import Any
from uuid import uuid4

import jwt

from tests.support.environment import SERVICE_SECRET


def service_token(secret: str = SERVICE_SECRET, **claims: Any) -> str:
    """The token backend-next is expected to sign. Pass a claim as None to omit it."""
    now = int(time.time())
    payload = {
        "iss": "vunlera-backend",
        "aud": "vunlera-ai",
        "iat": now,
        "exp": now + 30,
        "jti": str(uuid4()),
    } | claims
    return jwt.encode({k: v for k, v in payload.items() if v is not None}, secret, "HS256")


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
