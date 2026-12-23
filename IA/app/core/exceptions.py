"""Expected failures and the handlers that render every error the same way."""

from enum import StrEnum
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.core.logging import get_logger
from app.core.responses import error_response

logger = get_logger(__name__)


class ErrorCode(StrEnum):
    """Stable, client-facing codes, shared with backend-next where both have one."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    BAD_REQUEST = "BAD_REQUEST"
    UNAUTHORIZED = "UNAUTHORIZED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
    CONFLICT = "CONFLICT"
    PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"
    REQUEST_TIMEOUT = "REQUEST_TIMEOUT"
    INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR"


_CODE_BY_STATUS: dict[int, ErrorCode] = {
    400: ErrorCode.BAD_REQUEST,
    401: ErrorCode.UNAUTHORIZED,
    403: ErrorCode.FORBIDDEN,
    404: ErrorCode.NOT_FOUND,
    405: ErrorCode.METHOD_NOT_ALLOWED,
    409: ErrorCode.CONFLICT,
    413: ErrorCode.PAYLOAD_TOO_LARGE,
    503: ErrorCode.SERVICE_UNAVAILABLE,
    504: ErrorCode.REQUEST_TIMEOUT,
}


class AppError(Exception):
    """Expected failure with a stable code. The message is shown to the caller."""

    def __init__(
        self,
        code: ErrorCode,
        message: str,
        status: HTTPStatus = HTTPStatus.BAD_REQUEST,
        details: Any = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.details = details
        self.headers = headers


def not_found(what: str) -> AppError:
    return AppError(ErrorCode.NOT_FOUND, f"{what} not found.", HTTPStatus.NOT_FOUND)


def conflict(message: str) -> AppError:
    return AppError(ErrorCode.CONFLICT, message, HTTPStatus.CONFLICT)


def invalid(field: str, message: str) -> AppError:
    """Same shape as a validation error, for a rule that needs the database."""
    return AppError(
        ErrorCode.VALIDATION_ERROR,
        "Request validation failed.",
        details=[{"field": field, "messages": [message]}],
    )


def internal_error_response() -> JSONResponse:
    """The caller learns nothing about an unexpected failure."""
    return error_response(
        HTTPStatus.INTERNAL_SERVER_ERROR,
        ErrorCode.INTERNAL_SERVER_ERROR,
        "An unexpected error occurred.",
    )


async def _handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
    if exc.status >= HTTPStatus.INTERNAL_SERVER_ERROR:
        logger.error(
            "Request failed", event_type="http.error", error_code=exc.code.value, exc_info=exc
        )
    return error_response(exc.status, exc.code, exc.message, exc.details, exc.headers)


async def _handle_http_exception(_request: Request, exc: HTTPException) -> JSONResponse:
    fallback = ErrorCode.INTERNAL_SERVER_ERROR if exc.status_code >= 500 else ErrorCode.BAD_REQUEST
    code = _CODE_BY_STATUS.get(exc.status_code, fallback)
    headers = dict(exc.headers) if exc.headers else None
    return error_response(exc.status_code, code, str(exc.detail), headers=headers)


async def _handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    """400 and `[{field, messages}]`, like the validation pipe of backend-next."""
    messages: dict[str, list[str]] = {}
    for item in exc.errors():
        # loc[0] is where the value was: body, query, path or header.
        field = ".".join(str(part) for part in item["loc"][1:]) or str(item["loc"][0])
        messages.setdefault(field, []).append(item["msg"])
    details = [{"field": field, "messages": found} for field, found in messages.items()]
    return error_response(
        HTTPStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR, "Request validation failed.", details
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Unexpected exceptions are rendered by RequestContextMiddleware."""
    app.exception_handler(AppError)(_handle_app_error)
    app.exception_handler(HTTPException)(_handle_http_exception)
    app.exception_handler(RequestValidationError)(_handle_validation_error)
