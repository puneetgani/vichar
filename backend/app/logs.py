import logging

from app.middleware import RequestIdFilter

FORMAT = "%(asctime)s %(levelname)s %(name)s request=%(request_id)s %(message)s"


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.addFilter(RequestIdFilter())
    handler.setFormatter(logging.Formatter(FORMAT))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(logging.INFO)
    # Requests are logged by RequestLogMiddleware, which hides tokens in paths.
    logging.getLogger("uvicorn.access").disabled = True
    # httpx would otherwise log every model call's URL at info level.
    logging.getLogger("httpx").setLevel(logging.WARNING)
