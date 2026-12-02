import secrets
from collections.abc import Sequence
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import Row, Select, delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import ai, rate_limits, reports
from app.config import API_PREFIX, settings
from app.lookups import pool_or_404
from app.db import utcnow
from app.models import (
    Category,
    FileKind,
    Membership,
    Message,
    MessageKind,
    Pool,
    PoolFile,
    PoolOutcome,
    PoolStatus,
    SellerProfile,
    User,
)
from app.schemas import (
    CityOut,
    MemberOut,
    MuteUpdate,
    PoolCreate,
    PoolOut,
    PoolPreview,
    SellerDraftOut,
)
from app.security import CurrentUser, Db

router = APIRouter(tags=["pools"])

MEMBER_PREVIEW_SIZE = 3


def member_count_of(pool_id: int, db: Session) -> int:
    return db.scalar(select(func.count()).where(Membership.pool_id == pool_id)) or 0


def is_member(pool_id: int, user_id: int, db: Session) -> bool:
    return db.get(Membership, (pool_id, user_id)) is not None


def pool_query(user_id: int) -> Select:
    member_count = select(func.count()).where(Membership.pool_id == Pool.id).scalar_subquery()
    joined = exists().where(Membership.pool_id == Pool.id, Membership.user_id == user_id)
    muted = exists().where(
        Membership.pool_id == Pool.id, Membership.user_id == user_id, Membership.muted
    )
    return select(
        Pool, User.name, member_count.label("member_count"), joined.label("joined"), muted.label("muted")
    ).join(User, Pool.creator_id == User.id)


def member_previews(pool_ids: list[int], db: Session) -> dict[int, list[str]]:
    """The first few members of each pool, so a list of pools makes one query for names."""
    rank = func.row_number().over(
        partition_by=Membership.pool_id, order_by=(Membership.joined_at, Membership.user_id)
    )
    ranked = (
        select(Membership.pool_id, User.name, rank.label("rank"))
        .join(User, Membership.user_id == User.id)
        .where(Membership.pool_id.in_(pool_ids))
        .subquery()
    )
    rows = db.execute(
        select(ranked.c.pool_id, ranked.c.name)
        .where(ranked.c.rank <= MEMBER_PREVIEW_SIZE)
        .order_by(ranked.c.pool_id, ranked.c.rank)
    ).all()
    previews: dict[int, list[str]] = {}
    for pool_id, name in rows:
        previews.setdefault(pool_id, []).append(name or "Member")
    return previews


def public_file_url(stored_name: str) -> str:
    return f"/public/files/{stored_name}"


def to_pool_outs(rows: Sequence[Row], db: Session) -> list[PoolOut]:
    pool_ids = [row[0].id for row in rows]
    previews = member_previews(pool_ids, db)
    files: dict[int, list[PoolFile]] = {}
    for item in db.scalars(
        select(PoolFile).where(PoolFile.pool_id.in_(pool_ids)).order_by(PoolFile.id)
    ):
        files.setdefault(item.pool_id, []).append(item)

    outs = []
    for row in rows:
        pool_files = files.get(row[0].id, [])
        cover = next((item for item in reversed(pool_files) if item.kind == FileKind.cover), None)
        outs.append(
            to_pool_out(
                *row,
                previews.get(row[0].id, []),
                public_file_url(cover.stored_name) if cover else None,
                [public_file_url(item.stored_name) for item in pool_files if item.kind == FileKind.photo],
                sum(item.kind == FileKind.document for item in pool_files),
            )
        )
    return outs


def to_pool_out(
    pool: Pool,
    creator_name: str,
    member_count: int,
    joined: bool,
    muted: bool,
    member_preview: list[str],
    cover_url: str | None,
    photo_urls: list[str],
    document_count: int,
) -> PoolOut:
    return PoolOut(
        id=pool.id,
        title=pool.title,
        description=pool.description,
        category=pool.category,
        city=pool.city,
        target_size=pool.target_size,
        deadline=pool.deadline,
        status=pool.status,
        share_code=pool.share_code,
        creator_id=pool.creator_id,
        creator_name=creator_name or "Member",
        member_count=member_count,
        joined=joined,
        muted=muted,
        member_preview=member_preview,
        cover_url=cover_url,
        photo_urls=photo_urls,
        document_count=document_count,
        created_at=pool.created_at,
    )


def load_pool_out(pool_id: int, user_id: int, db: Session) -> PoolOut:
    row = db.execute(
        pool_query(user_id).where(Pool.id == pool_id).execution_options(populate_existing=True)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pool not found")
    return to_pool_outs([row], db)[0]


@router.post("/pools", status_code=status.HTTP_201_CREATED)
def create_pool(body: PoolCreate, response: Response, user: CurrentUser, db: Db) -> PoolOut:
    rate_limits.enforce(
        db,
        f"pool:{user.id}",
        settings.pools_per_day,
        rate_limits.DAY,
        "You've started the most pools allowed today. Try again tomorrow.",
    )
    pool = Pool(
        **body.model_dump(),
        creator_id=user.id,
        share_code=secrets.token_urlsafe(6),
    )
    db.add(pool)
    db.flush()
    db.add(Membership(pool_id=pool.id, user_id=user.id))
    db.add(Message(pool_id=pool.id, is_ai=True, body=ai.welcome_message(pool)))
    db.commit()
    response.headers["Location"] = f"{API_PREFIX}/pools/{pool.id}"
    return load_pool_out(pool.id, user.id, db)


@router.get("/pools")
def list_pools(
    user: CurrentUser,
    db: Db,
    category: Category | None = None,
    city: str | None = None,
    q: str | None = None,
    mine: bool = False,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[PoolOut]:
    query = pool_query(user.id)
    if mine:
        query = query.where(
            exists().where(Membership.pool_id == Pool.id, Membership.user_id == user.id)
        )
    else:
        query = query.where(Pool.status != PoolStatus.closed)
    if category:
        query = query.where(Pool.category == category)
    if city:
        query = query.where(func.lower(Pool.city) == city.strip().lower())
    if q and q.strip():
        query = query.where(Pool.title.icontains(q.strip(), autoescape=True))
    query = query.order_by(Pool.created_at.desc(), Pool.id.desc()).limit(limit).offset(offset)
    return to_pool_outs(db.execute(query).all(), db)


@router.get("/cities")
def list_cities(user: CurrentUser, db: Db) -> list[CityOut]:
    rows = db.execute(
        select(func.min(Pool.city), func.count())
        .where(Pool.status != PoolStatus.closed)
        .group_by(func.lower(Pool.city))
        .order_by(func.count().desc(), func.min(Pool.city))
    ).all()
    return [CityOut(city=city, pool_count=count) for city, count in rows]


@router.get("/pools/{pool_id}")
def get_pool(pool_id: int, user: CurrentUser, db: Db) -> PoolOut:
    return load_pool_out(pool_id, user.id, db)


@router.get("/pools/{pool_id}/members")
def list_members(
    pool_id: int,
    user: CurrentUser,
    db: Db,
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
) -> list[MemberOut]:
    pool = pool_or_404(pool_id, db)
    # Sellers quote the group as a whole, so they don't get to list who is in it.
    is_seller = db.scalar(select(exists().where(SellerProfile.user_id == user.id)))
    if is_seller and not is_member(pool_id, user.id, db):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Join this pool to see its members")
    completed = dict(
        db.execute(
            select(PoolOutcome.user_id, func.count())
            .where(PoolOutcome.bought)
            .group_by(PoolOutcome.user_id)
        ).all()
    )
    rows = db.execute(
        select(User.id, User.name)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.pool_id == pool_id)
        .order_by(User.id != pool.creator_id, Membership.joined_at, User.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return [
        MemberOut(
            id=member_id,
            name=name or "Member",
            is_creator=member_id == pool.creator_id,
            completed_pools=completed.get(member_id, 0),
        )
        for member_id, name in rows
    ]


@router.get("/pools/{pool_id}/seller-draft")
def seller_draft(pool_id: int, user: CurrentUser, db: Db) -> SellerDraftOut:
    pool = pool_or_404(pool_id, db)
    if pool.creator_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the poster can see this draft")
    if pool.status != PoolStatus.ready:
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool hasn't reached its target")
    return SellerDraftOut(body=ai.seller_draft(pool, member_count_of(pool_id, db), user.name))


@router.put("/pools/{pool_id}/mute")
def set_muted(pool_id: int, body: MuteUpdate, user: CurrentUser, db: Db) -> PoolOut:
    membership = db.get(Membership, (pool_id, user.id))
    if membership is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Join this pool to mute it")
    membership.muted = body.muted
    db.commit()
    return load_pool_out(pool_id, user.id, db)


@router.get("/public/pools/{share_code}")
def preview_pool(share_code: str, db: Db) -> PoolPreview:
    pool = db.scalar(select(Pool).where(Pool.share_code == share_code))
    if pool is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pool not found")
    cover = db.scalar(
        select(PoolFile.stored_name)
        .where(PoolFile.pool_id == pool.id, PoolFile.kind == FileKind.cover)
        .order_by(PoolFile.id.desc())
        .limit(1)
    )
    return PoolPreview(
        id=pool.id,
        title=pool.title,
        category=pool.category,
        city=pool.city,
        target_size=pool.target_size,
        status=pool.status,
        member_count=member_count_of(pool.id, db),
        creator_name=db.scalar(select(User.name).where(User.id == pool.creator_id)) or "Member",
        deadline=pool.deadline,
        cover_url=public_file_url(cover) if cover else None,
    )


@router.post("/pools/{pool_id}/join")
def join_pool(pool_id: int, user: CurrentUser, db: Db) -> PoolOut:
    # The row lock keeps two people taking the last spot from both missing, or both
    # announcing, the moment the pool reaches its target.
    pool = pool_or_404(pool_id, db, lock=True)
    if is_member(pool_id, user.id, db):
        db.rollback()
        return load_pool_out(pool_id, user.id, db)
    if pool.status == PoolStatus.closed:
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool is closed")
    if pool.deadline is not None and pool.deadline < utcnow():
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool's deadline has passed")

    db.execute(insert(Membership).values(pool_id=pool_id, user_id=user.id).on_conflict_do_nothing())
    db.add(
        Message(pool_id=pool_id, user_id=user.id, kind=MessageKind.join, body=f"{user.name} joined")
    )
    count = member_count_of(pool_id, db)
    if pool.status == PoolStatus.open and count >= pool.target_size:
        pool.status = PoolStatus.ready
        poster_name = db.scalar(select(User.name).where(User.id == pool.creator_id)) or "The poster"
        db.add(
            Message(
                pool_id=pool_id,
                is_ai=True,
                kind=MessageKind.ready,
                body=ai.ready_message(pool, count, poster_name),
            )
        )
        reports.start_when_ready(pool, db)
    db.commit()
    return load_pool_out(pool_id, user.id, db)


@router.post("/pools/{pool_id}/leave")
def leave_pool(pool_id: int, user: CurrentUser, db: Db) -> PoolOut:
    pool = pool_or_404(pool_id, db, lock=True)
    if pool.creator_id == user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "The poster can close the pool, not leave it")

    db.execute(
        delete(Membership).where(Membership.pool_id == pool_id, Membership.user_id == user.id)
    )
    if pool.status == PoolStatus.ready and member_count_of(pool_id, db) < pool.target_size:
        pool.status = PoolStatus.open
    db.commit()
    return load_pool_out(pool_id, user.id, db)


@router.delete("/pools/{pool_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pool(pool_id: int, user: CurrentUser, db: Db) -> None:
    pool = pool_or_404(pool_id, db, lock=True)
    if pool.creator_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who started this pool can delete it")
    stored_names = db.scalars(select(PoolFile.stored_name).where(PoolFile.pool_id == pool_id)).all()
    # Members, messages, reports and file records go with the pool through their foreign keys.
    db.delete(pool)
    db.commit()
    # After the commit, so a failed delete never leaves a pool pointing at missing files.
    for stored_name in stored_names:
        (Path(settings.upload_dir) / stored_name).unlink(missing_ok=True)


@router.post("/pools/{pool_id}/close")
def close_pool(pool_id: int, user: CurrentUser, db: Db) -> PoolOut:
    pool = pool_or_404(pool_id, db, lock=True)
    if pool.creator_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the poster can close this pool")
    pool.status = PoolStatus.closed
    db.commit()
    return load_pool_out(pool_id, user.id, db)
