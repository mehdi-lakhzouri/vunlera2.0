"""Authentication of the NestJS backend.

backend-next signs a short-lived HS256 JWT for each call. It has already checked
the user, the role and the access to the project: this service never sees a Better
Auth session and takes no authorization decision of its own.
"""

from http import HTTPStatus
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import ConfigDict, Field, ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings
from app.core.exceptions import AppError, ErrorCode, invalid
from app.core.logging import get_logger
from app.core.resources import ResourcesDep
from app.core.responses import ApiModel

logger = get_logger(__name__)

ISSUER = "vunlera-backend"
AUDIENCE = "vunlera-ai"
ALGORITHM = "HS256"
CLOCK_SKEW_SECONDS = 5

_bearer = HTTPBearer(auto_error=False, description="Service token signed by backend-next")


class ServiceCaller(ApiModel):
    """Who is calling, and for whom. `actor_id` is None for a background job."""

    service: str
    actor_id: UUID | None = None
    project_id: UUID | None = None


class _Claims(ApiModel):
    model_config = ConfigDict(extra="ignore")

    iss: str
    iat: int
    exp: int
    jti: str = Field(min_length=16, max_length=64, pattern=r"^[\w-]+$")
    actor_id: UUID | None = None
    project_id: UUID | None = None


def _unauthorized(reason: str) -> AppError:
    # The caller gets one message for every case; the reason stays in the logs.
    logger.warning("Service token refused", event_type="auth.service_refused", reason=reason)
    return AppError(
        ErrorCode.UNAUTHORIZED,
        "A valid service token is required.",
        HTTPStatus.UNAUTHORIZED,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _decode(token: str, settings: Settings) -> _Claims:
    failure = "invalid"
    for secret in settings.service_auth_secrets:
        try:
            payload = jwt.decode(
                token,
                secret,
                algorithms=[ALGORITHM],
                audience=AUDIENCE,
                issuer=ISSUER,
                leeway=CLOCK_SKEW_SECONDS,
                options={"require": ["iss", "aud", "iat", "exp", "jti"]},
            )
            claims = _Claims.model_validate(payload)
        except jwt.InvalidSignatureError:
            failure = "signature"
            continue
        except (jwt.InvalidTokenError, ValidationError) as exc:
            raise _unauthorized(type(exc).__name__) from None
        if claims.exp - claims.iat > settings.service_auth_max_ttl_seconds:
            raise _unauthorized("lifetime")
        return claims
    raise _unauthorized(failure)


async def _use_once(claims: _Claims, redis: Redis, settings: Settings) -> None:
    """A token works once. Without Redis nothing is accepted."""
    lifetime = settings.service_auth_max_ttl_seconds + 2 * CLOCK_SKEW_SECONDS
    key = f"{settings.redis_key_prefix}service-token:{claims.jti}"
    try:
        first_use = await redis.set(key, "1", nx=True, ex=lifetime)
    except RedisError as exc:
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "Authentication is temporarily unavailable.",
            HTTPStatus.SERVICE_UNAVAILABLE,
        ) from exc
    if not first_use:
        raise _unauthorized("replayed")


async def require_service(
    resources: ResourcesDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> ServiceCaller:
    if credentials is None:
        raise _unauthorized("missing")
    claims = _decode(credentials.credentials, resources.settings)
    await _use_once(claims, resources.redis, resources.settings)
    return ServiceCaller(service=claims.iss, actor_id=claims.actor_id, project_id=claims.project_id)


CallerDep = Annotated[ServiceCaller, Depends(require_service)]


def _project(caller: CallerDep) -> UUID:
    if caller.project_id is None:
        raise invalid("projectId", "is missing from the service token")
    return caller.project_id


ProjectDep = Annotated[UUID, Depends(_project)]
