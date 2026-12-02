import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import errors
from app.config import API_PREFIX, settings
from app.db import engine
from app.logs import configure_logging
from app.middleware import BodyLimitMiddleware, RequestLogMiddleware
from app.nudger import nudge_forever
from app.reports import report_worker
from app.security import Db
from app.routers import auth, chat, files, notifications, pools, quotes, reports, sellers, web


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    tasks = []
    if settings.run_nudger:
        tasks.append(asyncio.create_task(nudge_forever()))
    if settings.run_report_worker:
        tasks.extend(asyncio.create_task(report_worker()) for _ in range(settings.report_workers))
    yield
    for task in tasks:
        task.cancel()
    engine.dispose()


app = FastAPI(
    title="Toli",
    lifespan=lifespan,
    docs_url="/docs" if settings.enable_docs else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.enable_docs else None,
)
app.add_exception_handler(StarletteHTTPException, errors.http_error)
app.add_exception_handler(RequestValidationError, errors.validation_error)
app.add_exception_handler(OperationalError, errors.database_busy)
app.add_exception_handler(PoolTimeoutError, errors.database_busy)
app.add_exception_handler(Exception, errors.unexpected_error)
# The last one added runs first, so every request gets an ID before its size is checked.
app.add_middleware(BodyLimitMiddleware)
app.add_middleware(RequestLogMiddleware)
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(pools.router, prefix=API_PREFIX)
app.include_router(chat.router, prefix=API_PREFIX)
app.include_router(notifications.router, prefix=API_PREFIX)
app.include_router(reports.router, prefix=API_PREFIX)
app.include_router(files.router, prefix=API_PREFIX)
app.include_router(quotes.router, prefix=API_PREFIX)
app.include_router(sellers.router, prefix=API_PREFIX)
app.include_router(web.router)


@app.get("/health")
def health() -> dict[str, str]:
    """Says the process is running. Use this to decide when to restart it."""
    return {"status": "ok"}


@app.get("/ready")
def ready(db: Db) -> dict[str, str]:
    """Says the app can serve requests. Use this to decide when to send it traffic."""
    db.execute(text("SELECT 1"))
    return {"status": "ok"}
