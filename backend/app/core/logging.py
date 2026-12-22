import json
import logging
import re
from datetime import UTC, datetime
from time import perf_counter
from uuid import uuid4

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("automl_studio")
REQUEST_ID_HEADER = "X-Request-ID"
_REQUEST_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        values = {
            "timestamp": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "event": record.getMessage(),
        }
        for key in (
            "request_id",
            "method",
            "path",
            "status",
            "duration_ms",
            "exception_type",
            "job_id",
            "experiment_id",
            "worker_id",
            "attempt_id",
            "stage",
            "failure_code",
            "peak_rss_kib",
            "artifact_bytes",
        ):
            if key in record.__dict__:
                values[key] = record.__dict__[key]
        return json.dumps(values)


def configure_logging(level: str) -> None:
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonFormatter())
        logger.addHandler(handler)
    logger.setLevel(level)
    logger.propagate = False


def request_log_fields(scope: Scope) -> dict[str, str]:
    if scope.get("endpoint") is None:
        path = "<unmatched>"
    elif scope.get("path_params"):
        path = getattr(scope.get("route"), "path", "<parameterized>")
    else:
        path = scope["path"]
    return {
        "request_id": scope["state"]["request_id"],
        "method": scope["method"],
        "path": path,
    }


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = Headers(scope=scope).getlist(REQUEST_ID_HEADER)
        request_id = (
            incoming[0]
            if len(incoming) == 1 and _REQUEST_ID.fullmatch(incoming[0])
            else uuid4().hex
        )
        scope.setdefault("state", {})["request_id"] = request_id
        start = perf_counter()
        status = 500

        async def send_response(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
                MutableHeaders(scope=message)["Cache-Control"] = "no-store"
            await send(message)

        try:
            await self.app(scope, receive, send_response)
        finally:
            logger.info(
                "request.completed",
                extra={
                    **request_log_fields(scope),
                    "status": status,
                    "duration_ms": round((perf_counter() - start) * 1000, 2),
                },
            )
