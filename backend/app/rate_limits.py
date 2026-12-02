"""Limits stored in Postgres, so they hold across workers without another service."""

from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db import utcnow
from app.models import RateEvent

DAY = timedelta(days=1)


def too_many(message: str, window: timedelta) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        message,
        headers={"Retry-After": str(int(window.total_seconds()))},
    )


def _lock(db: Session, key: str) -> None:
    # Held until commit, so two requests at once can't both take the last slot.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0))))


def blocked(db: Session, key: str, limit: int, window: timedelta) -> bool:
    _lock(db, key)
    db.execute(delete(RateEvent).where(RateEvent.key == key, RateEvent.created_at <= utcnow() - window))
    count = db.scalar(select(func.count()).where(RateEvent.key == key))
    return count >= limit


def record(db: Session, key: str) -> None:
    db.add(RateEvent(key=key))
    db.flush()


def clear(db: Session, key: str) -> None:
    db.execute(delete(RateEvent).where(RateEvent.key == key))


def hit(db: Session, key: str, limit: int, window: timedelta) -> bool:
    """Counts one use, or returns False when the limit has been reached."""
    if blocked(db, key, limit, window):
        return False
    record(db, key)
    return True


def enforce(db: Session, key: str, limit: int, window: timedelta, message: str) -> None:
    if not hit(db, key, limit, window):
        raise too_many(message, window)
