import json
import logging
import re
import time
import uuid
from contextvars import ContextVar

from fastapi import HTTPException, status
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("app.requests")

MB = 1024 * 1024
MAX_BODY_BYTES = MB
# The largest upload, plus room for the form around it.
MAX_UPLOAD_BODY_BYTES = 51 * MB
UPLOAD_PATH = re.compile(r"(/pools/\d+/files|/quotes/check)$")
# These paths carry a token that works as a link, so it stays out of logs.
PRIVATE_PATH = re.compile(r"(/public/(?:documents|files|pools)/|^/p/)[^/]+")
SAFE_REQUEST_ID = re.compile(r"^[\w-]{8,64}$")

request_id: ContextVar[str] = ContextVar("request_id", default="-")


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id.get()
        return True


def safe_path(path: str) -> str:
    return PRIVATE_PATH.sub(r"\1[hidden]", path)


class BodyLimitMiddleware:
    """Runs before any parsing, so an oversized upload is stopped before login is checked."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        limit = MAX_UPLOAD_BODY_BYTES if UPLOAD_PATH.search(scope["path"]) else MAX_BODY_BYTES
        headers = dict(scope["headers"])
        declared = headers.get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            await self.refuse(send, limit)
            return

        received = 0

        # A sender can leave the length out, so what actually arrives is counted too.
        async def counted() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise HTTPException(
                        status.HTTP_413_CONTENT_TOO_LARGE, f"Requests can be up to {limit // MB} MB"
                    )
            return message

        await self.app(scope, counted, send)

    async def refuse(self, send: Send, limit: int) -> None:
        body = json.dumps(
            {"error": {"code": "file_too_large", "message": f"Requests can be up to {limit // MB} MB"}}
        ).encode()
        await send(
            {
                "type": "http.response.start",
                "status": status.HTTP_413_CONTENT_TOO_LARGE,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode()),
                    (b"connection", b"close"),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})


class RequestLogMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        supplied = dict(scope["headers"]).get(b"x-request-id", b"").decode("latin-1")
        current = supplied if SAFE_REQUEST_ID.match(supplied) else uuid.uuid4().hex
        token = request_id.set(current)
        started = time.perf_counter()
        response_status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal response_status
            if message["type"] == "http.response.start":
                response_status = message["status"]
                message.setdefault("headers", [])
                message["headers"] = [*message["headers"], (b"x-request-id", current.encode())]
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            # Only the path, because query strings can hold search text.
            logger.info(
                "%s %s %s %dms",
                scope["method"],
                safe_path(scope["path"]),
                response_status,
                (time.perf_counter() - started) * 1000,
            )
            request_id.reset(token)
