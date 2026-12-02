"""Every error leaves the API as {"error": {"code", "message"}}, so the app can act on the code."""

import logging

from fastapi import Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)

RETRY_AFTER_SECONDS = 5

CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "file_too_large",
    415: "unsupported_file",
    429: "rate_limited",
    503: "unavailable",
}


def body(code: str, message: str, details: list[dict] | None = None) -> dict:
    error: dict = {"code": code, "message": message}
    if details:
        error["details"] = details
    return {"error": error}


async def http_error(_: Request, error: HTTPException) -> JSONResponse:
    code = CODES.get(error.status_code, "error")
    return JSONResponse(
        body(code, str(error.detail)), status_code=error.status_code, headers=error.headers
    )


async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    # Built by hand, because the default response echoes what the person submitted.
    details = [
        {"field": ".".join(str(part) for part in item["loc"][1:]), "message": item["msg"]}
        for item in error.errors()
    ]
    return JSONResponse(
        body("validation_error", "Check the details and try again.", details),
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


async def database_busy(_: Request, error: Exception) -> JSONResponse:
    # Timeouts and a full connection pool pass, so the app is told to try again.
    logger.warning("Database unavailable: %s", type(error).__name__)
    return JSONResponse(
        body("busy", "Toli is busy right now. Try again in a moment."),
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        headers={"Retry-After": str(RETRY_AFTER_SECONDS)},
    )


async def unexpected_error(_: Request, error: Exception) -> JSONResponse:
    logger.exception("Unexpected error", exc_info=error)
    return JSONResponse(
        body("internal_error", "Something went wrong. Please try again."),
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
