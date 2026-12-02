import re

from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Response, status
from sqlalchemy import exists, func, select, update
from sqlalchemy.orm import Session

from app import ai, rate_limits
from app.config import API_PREFIX, settings
from app.lookups import pool_or_404
from app.db import SessionLocal
from app.models import Membership, Message, Pool, PoolStatus, User
from app.routers.pools import is_member, member_count_of, pool_query, to_pool_outs
from app.schemas import ChatOut, MessageCreate, MessageOut, ReadUpdate
from app.security import CurrentUser, Db

router = APIRouter(tags=["chat"])

AI_MENTION = re.compile(r"(^|\s)@ai\b", re.IGNORECASE)
AI_CONTEXT_MESSAGES = 30


def to_message_out(message: Message, author: str | None) -> MessageOut:
    if message.is_ai:
        name = "Toli AI"
    else:
        name = author or "Member"
    return MessageOut(
        id=message.id,
        pool_id=message.pool_id,
        user_id=message.user_id,
        author_name=name,
        is_ai=message.is_ai,
        kind=message.kind,
        report_id=message.report_id,
        body=message.body,
        created_at=message.created_at,
    )


def require_member(pool_id: int, user_id: int, db: Session) -> Pool:
    pool = pool_or_404(pool_id, db)
    if not is_member(pool_id, user_id, db):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Join this pool to see its chat")
    return pool


def recent_transcript(pool_id: int, db: Session) -> list[tuple[str, str]]:
    rows = db.execute(
        select(Message, User.name)
        .outerjoin(User, Message.user_id == User.id)
        .where(Message.pool_id == pool_id)
        .order_by(Message.id.desc())
        .limit(AI_CONTEXT_MESSAGES)
    ).all()
    return [(to_message_out(m, name).author_name, m.body) for m, name in reversed(rows)]


def reply_as_ai(pool_id: int, asker_id: int) -> None:
    # Runs after the response is sent, so it needs its own session.
    with SessionLocal() as db:
        pool = db.get(Pool, pool_id)
        if pool is None:
            return
        members = member_count_of(pool_id, db)
        transcript = recent_transcript(pool_id, db)
        # The model can take many seconds, so no transaction stays open while it runs.
        db.commit()
        body = ai.reply_message(pool, members, transcript)
        db.add(Message(pool_id=pool_id, is_ai=True, reply_to_user_id=asker_id, body=body))
        db.commit()


@router.get("/chats")
def list_chats(
    user: CurrentUser,
    db: Db,
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[ChatOut]:
    joined = exists().where(Membership.pool_id == Pool.id, Membership.user_id == user.id)
    pools = to_pool_outs(db.execute(pool_query(user.id).where(joined)).all(), db)
    pool_ids = [pool.id for pool in pools]

    latest_ids = select(func.max(Message.id)).where(Message.pool_id.in_(pool_ids)).group_by(Message.pool_id)
    latest = {
        message.pool_id: to_message_out(message, name)
        for message, name in db.execute(
            select(Message, User.name)
            .outerjoin(User, Message.user_id == User.id)
            .where(Message.id.in_(latest_ids))
        ).all()
    }
    unread = dict(
        db.execute(
            select(Message.pool_id, func.count())
            .join(
                Membership,
                (Membership.pool_id == Message.pool_id) & (Membership.user_id == user.id),
            )
            .where(Message.id > Membership.last_read_id, Message.user_id.is_distinct_from(user.id))
            .group_by(Message.pool_id)
        ).all()
    )
    chats = [
        ChatOut(pool=pool, last_message=latest.get(pool.id), unread_count=unread.get(pool.id, 0))
        for pool in pools
    ]
    newest_first = sorted(
        chats,
        key=lambda chat: chat.last_message.created_at if chat.last_message else chat.pool.created_at,
        reverse=True,
    )
    return newest_first[offset : offset + limit]


@router.post("/pools/{pool_id}/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_read(pool_id: int, body: ReadUpdate, user: CurrentUser, db: Db) -> None:
    require_member(pool_id, user.id, db)
    db.execute(
        update(Membership)
        .where(Membership.pool_id == pool_id, Membership.user_id == user.id)
        .values(last_read_id=func.greatest(Membership.last_read_id, body.last_id))
    )
    db.commit()


@router.get("/pools/{pool_id}/messages")
def list_messages(
    pool_id: int,
    user: CurrentUser,
    db: Db,
    after_id: int = Query(default=0, ge=0),
    before_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=100, ge=1, le=200),
) -> list[MessageOut]:
    """Oldest first. after_id reads forward; otherwise this returns the newest page."""
    require_member(pool_id, user.id, db)
    query = (
        select(Message, User.name)
        .outerjoin(User, Message.user_id == User.id)
        .where(Message.pool_id == pool_id)
    )
    if after_id:
        rows = db.execute(query.where(Message.id > after_id).order_by(Message.id).limit(limit)).all()
    else:
        if before_id is not None:
            query = query.where(Message.id < before_id)
        rows = list(reversed(db.execute(query.order_by(Message.id.desc()).limit(limit)).all()))
    return [to_message_out(message, name) for message, name in rows]


@router.post("/pools/{pool_id}/messages", status_code=status.HTTP_201_CREATED)
def post_message(
    pool_id: int,
    body: MessageCreate,
    tasks: BackgroundTasks,
    response: Response,
    user: CurrentUser,
    db: Db,
) -> MessageOut:
    pool = require_member(pool_id, user.id, db)
    if pool.status == PoolStatus.closed:
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool is closed")

    mentions_ai = bool(AI_MENTION.search(body.body))
    if mentions_ai:
        rate_limits.enforce(
            db,
            f"ai:{user.id}",
            settings.ai_mentions_per_hour,
            timedelta(hours=1),
            "You've asked Toli AI a lot this hour. Try again later.",
        )
    message = Message(pool_id=pool_id, user_id=user.id, body=body.body)
    db.add(message)
    db.commit()
    response.headers["Location"] = f"{API_PREFIX}/pools/{pool_id}/messages?after_id={message.id - 1}"
    if mentions_ai:
        tasks.add_task(reply_as_ai, pool_id, user.id)
    return to_message_out(message, user.name)
