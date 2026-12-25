"""Pure ASGI middleware: BaseHTTPMiddleware would break context variables."""

import asyncio
from http import HTTPStatus
from time import perf_counter

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import Settings
from app.core.context import new_context, set_context
from app.core.exceptions import ErrorCode, internal_error_response
from app.core.logging import get_logger
from app.core.responses import error_response

logger = get_logger(__name__)

_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}
_TOO_LARGE = "Request body is too large."
_HEALTH_PATH = "/api/v1/health"
_IMPORT_PATH = "/api/v1/scans/import"


class RequestContextMiddleware:
    """Outermost layer: identifiers, access log, and the last word on failures."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        context = new_context(Headers(scope=scope).get("x-correlation-id"))
        set_context(context)
        started = perf_counter()
        status = 0

        async def send_with_headers(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Request-Id"] = context.request_id
                headers["X-Correlation-Id"] = context.correlation_id
                headers.update(_SECURITY_HEADERS)
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception as exc:
            logger.error(
                "Request failed",
                event_type="http.error",
                error_code=ErrorCode.INTERNAL_SERVER_ERROR.value,
                exc_info=exc,
            )
            # A response already under way cannot be replaced.
            if status:
                raise
            await internal_error_response()(scope, receive, send_with_headers)
        finally:
            self._log_access(scope, status, perf_counter() - started)
            set_context(None)

    @staticmethod
    def _log_access(scope: Scope, status: int, elapsed: float) -> None:
        path: str = scope["path"]  # Never the query string: it may carry a token.
        if path.startswith(_HEALTH_PATH) and status < 400:
            return
        log = logger.error if status >= 500 else logger.warning if status >= 400 else logger.info
        log(
            "Request completed",
            event_type="http.request.completed",
            method=scope["method"],
            path=path,
            status_code=status,
            duration_ms=round(elapsed * 1000, 1),
        )


class RequestLimitsMiddleware:
    """Bounds the body size and the time spent on one request.

    FastAPI's own `max_body_size` answers in plain text, outside the envelope.
    """

    def __init__(
        self, app: ASGIApp, max_body_bytes: int, max_report_bytes: int, timeout_seconds: float
    ) -> None:
        self.app = app
        self.max_body_bytes = max_body_bytes
        self.max_report_bytes = max_report_bytes
        self.timeout_seconds = timeout_seconds

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        limit = self.max_report_bytes if scope["path"] == _IMPORT_PATH else self.max_body_bytes
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isascii() and declared.isdigit() and int(declared) > limit:
            response = error_response(
                HTTPStatus.CONTENT_TOO_LARGE, ErrorCode.PAYLOAD_TOO_LARGE, _TOO_LARGE
            )
            await response(scope, receive, send)
            return

        received = 0
        started = False

        async def limited_receive() -> Message:
            # Content-Length is optional and can lie: count what really arrives.
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                # FastAPI turns any other exception raised here into a 400.
                raise HTTPException(HTTPStatus.CONTENT_TOO_LARGE, _TOO_LARGE)
            return message

        async def tracked_send(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        timer = asyncio.timeout(self.timeout_seconds)
        try:
            async with timer:
                await self.app(scope, limited_receive, tracked_send)
        except TimeoutError:
            if started or not timer.expired():
                raise
            response = error_response(
                HTTPStatus.GATEWAY_TIMEOUT,
                ErrorCode.REQUEST_TIMEOUT,
                "The request took too long.",
            )
            await response(scope, receive, send)


def register_middleware(app: FastAPI, settings: Settings) -> None:
    """The last one added runs first."""
    app.add_middleware(
        RequestLimitsMiddleware,
        max_body_bytes=settings.request_max_body_bytes,
        max_report_bytes=settings.scan_report_max_bytes,
        timeout_seconds=settings.request_timeout_seconds,
    )
    if settings.trusted_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.trusted_origins),
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Authorization", "Content-Type", "X-Correlation-Id"],
            expose_headers=["X-Request-Id", "X-Correlation-Id"],
            allow_credentials=False,
        )
    app.add_middleware(RequestContextMiddleware)
