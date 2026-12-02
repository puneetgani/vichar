import asyncio
import logging
from datetime import datetime, timedelta

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app import ai
from app.config import settings
from app.db import SessionLocal, utcnow
from app.models import Message, MessageKind, Pool, PoolStatus, RateEvent
from app.routers.chat import recent_transcript
from app.routers.pools import member_count_of

logger = logging.getLogger(__name__)

# After the AI has spoken, wait longer so it doesn't talk to an empty room.
AI_LAST_WAIT_MULTIPLIER = 3
# Longer than any limit's window.
RATE_EVENT_RETENTION = timedelta(days=2)


def idle_pools(db: Session, now: datetime) -> list[Pool]:
    idle_limit = timedelta(hours=settings.nudge_idle_hours)
    latest = (
        select(Message.pool_id, func.max(Message.id).label("message_id"))
        .group_by(Message.pool_id)
        .subquery()
    )
    rows = db.execute(
        select(Pool, Message)
        .join(latest, latest.c.pool_id == Pool.id)
        .join(Message, Message.id == latest.c.message_id)
        .where(Pool.status != PoolStatus.closed)
    ).all()
    return [
        pool
        for pool, last in rows
        if now - last.created_at >= (idle_limit * AI_LAST_WAIT_MULTIPLIER if last.is_ai else idle_limit)
    ]


def claim(pool_id: int, now: datetime, db: Session) -> bool:
    """Only one worker's update can match, so only that worker sends the nudge."""
    since = now - timedelta(hours=settings.nudge_idle_hours)
    claimed = db.execute(
        update(Pool)
        .where(
            Pool.id == pool_id,
            or_(Pool.nudge_claimed_at.is_(None), Pool.nudge_claimed_at <= since),
        )
        .values(nudge_claimed_at=now)
    )
    db.commit()
    return claimed.rowcount == 1


def run_nudges(db: Session, now: datetime | None = None) -> int:
    now = now or utcnow()
    nudged = 0
    for pool in idle_pools(db, now):
        if not claim(pool.id, now, db):
            continue
        members = member_count_of(pool.id, db)
        transcript = recent_transcript(pool.id, db)
        # The model can take many seconds, so no transaction stays open while it runs.
        db.commit()
        body = ai.nudge_message(pool, members, transcript)
        db.add(Message(pool_id=pool.id, is_ai=True, kind=MessageKind.nudge, body=body))
        db.commit()
        nudged += 1
    return nudged


def remove_expired_rate_events(db: Session, now: datetime | None = None) -> int:
    expired = db.execute(
        delete(RateEvent).where(RateEvent.created_at < (now or utcnow()) - RATE_EVENT_RETENTION)
    )
    db.commit()
    return expired.rowcount


def _run_once() -> int:
    with SessionLocal() as db:
        remove_expired_rate_events(db)
        return run_nudges(db)


async def nudge_forever() -> None:
    while True:
        await asyncio.sleep(settings.nudge_interval_seconds)
        try:
            await asyncio.to_thread(_run_once)
        except Exception:
            logger.exception("Nudge run failed")
