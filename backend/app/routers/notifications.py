import re

from fastapi import APIRouter, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import aliased

from app.db import utcnow
from app.models import Membership, Message, MessageKind, Pool, User
from app.schemas import NotificationOut
from app.security import CurrentUser, Db

router = APIRouter(tags=["notifications"])

FEED_SIZE = 50


def mention_pattern(name: str) -> str | None:
    first_name = name.split()[0] if name.split() else ""
    if not first_name:
        return None
    return rf"(^|\s)@{re.escape(first_name)}\M"


def kind_for(message: Message, user_id: int) -> str:
    if message.reply_to_user_id == user_id:
        return "answer"
    if message.kind == MessageKind.chat:
        return "mention"
    return message.kind.value


@router.get("/notifications")
def list_notifications(user: CurrentUser, db: Db) -> list[NotificationOut]:
    """Built from each pool's messages, so there is nothing to fan out when one is sent."""
    relevant = [
        Message.kind.in_(
            (MessageKind.join, MessageKind.ready, MessageKind.nudge, MessageKind.report)
        ),
        Message.reply_to_user_id == user.id,
    ]
    pattern = mention_pattern(user.name)
    if pattern:
        relevant.append(Message.body.regexp_match(pattern, flags="i"))

    other = aliased(Membership)
    member_count = select(func.count()).where(other.pool_id == Pool.id).scalar_subquery()
    rows = db.execute(
        select(Message, User.name, Pool, member_count)
        .join(Pool, Message.pool_id == Pool.id)
        .join(Membership, (Membership.pool_id == Pool.id) & (Membership.user_id == user.id))
        .outerjoin(User, Message.user_id == User.id)
        .where(
            ~Membership.muted,
            Message.created_at >= Membership.joined_at,
            Message.user_id.is_distinct_from(user.id),
            or_(*relevant),
        )
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(FEED_SIZE)
    ).all()

    read_at = user.notifications_read_at
    return [
        NotificationOut(
            id=message.id,
            kind=kind_for(message, user.id),
            actor_name="Toli AI" if message.is_ai else name or "Member",
            pool_id=pool.id,
            pool_title=pool.title,
            member_count=count,
            target_size=pool.target_size,
            unread=read_at is None or message.created_at > read_at,
            created_at=message.created_at,
        )
        for message, name, pool, count in rows
    ]


@router.post("/notifications/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_read(user: CurrentUser, db: Db) -> None:
    user.notifications_read_at = utcnow()
    db.commit()
