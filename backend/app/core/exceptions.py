from http import HTTPStatus

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import logger, request_log_fields

_ERROR_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMITED",
    503: "SERVICE_UNAVAILABLE",
}
_VALIDATION_SOURCES = {"body", "query", "path", "header", "cookie"}


class ValidationDetail(BaseModel):
    source: str
    type: str


class ErrorBody(BaseModel):
    code: str
    message: str
    request_id: str
    details: list[ValidationDetail] | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


def error_response(
    status: int,
    code: str,
    message: str,
    request_id: str,
    *,
    details: list[ValidationDetail] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorBody(code=code, message=message, request_id=request_id, details=details)
    )
    return JSONResponse(body.model_dump(exclude_none=True), status_code=status, headers=headers)


async def handle_http_error(request: Request, exc: HTTPException) -> Response:
    if exc.status_code < 200 or exc.status_code in {204, 205, 304}:
        return Response(status_code=exc.status_code, headers=exc.headers)
    try:
        message = HTTPStatus(exc.status_code).phrase
    except ValueError:
        message = "Request failed."
    return error_response(
        exc.status_code,
        _ERROR_CODES.get(exc.status_code, f"HTTP_{exc.status_code}"),
        message,
        request.state.request_id,
        headers=exc.headers,
    )


async def handle_validation_error(request: Request, exc: RequestValidationError) -> Response:
    # Validation input, custom messages and dictionary keys can contain private data.
    details = []
    for error in exc.errors():
        source = str(error["loc"][0]) if error["loc"] else "request"
        details.append(
            ValidationDetail(
                source=source if source in _VALIDATION_SOURCES else "request",
                type=error["type"],
            )
        )
    return error_response(
        422,
        "VALIDATION_ERROR",
        "Request validation failed.",
        request.state.request_id,
        details=details,
    )


class UnexpectedErrorMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        response_started = False

        async def send_response(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, send_response)
        except Exception as exc:
            fields = request_log_fields(scope)
            logger.error(
                "request.failed",
                extra={**fields, "status": 500, "exception_type": type(exc).__name__},
            )
            if response_started:
                raise RuntimeError("HTTP response was interrupted.") from None
            response = error_response(
                500, "INTERNAL_SERVER_ERROR", "Internal server error.", fields["request_id"]
            )
            await response(scope, receive, send)
