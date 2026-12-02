from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import rate_limits
from app.config import settings
from app.lookups import pool_or_404
from app.models import (
    FileKind,
    Membership,
    Message,
    MessageKind,
    Pool,
    PoolFile,
    PoolOutcome,
    PoolStatus,
    QuoteKind,
    SellerOffer,
    SellerProfile,
    SellerStatus,
    SharedQuote,
    User,
)
from app.routers.chat import require_member
from app.routers.pools import public_file_url
from app.schemas import (
    InboxPool,
    OfferCreate,
    OfferOut,
    OutcomeSummary,
    OutcomeUpdate,
    SellerApply,
    SellerProfileOut,
)
from app.security import CurrentUser, Db

router = APIRouter(tags=["sellers"])

INBOX_SIZE = 50


def verified_seller(user: User, db: Session) -> SellerProfile:
    seller = db.scalar(select(SellerProfile).where(SellerProfile.user_id == user.id))
    if seller is None or seller.status != SellerStatus.verified:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only verified sellers can do this")
    return seller


@router.put("/sellers/me")
def apply_as_seller(body: SellerApply, user: CurrentUser, db: Db) -> SellerProfileOut:
    seller = db.scalar(select(SellerProfile).where(SellerProfile.user_id == user.id))
    categories = [category.value for category in body.categories]
    if seller is None:
        seller = SellerProfile(user_id=user.id, categories=categories, **body.model_dump(exclude={"categories"}))
        db.add(seller)
    else:
        seller.business_name = body.business_name
        seller.city = body.city
        seller.categories = categories
        seller.gst_number = body.gst_number
        # What was verified has changed, so it needs another look.
        seller.status = SellerStatus.pending
    db.commit()
    return SellerProfileOut.model_validate(seller)


@router.get("/sellers/me")
def my_seller_profile(user: CurrentUser, db: Db) -> SellerProfileOut | None:
    seller = db.scalar(select(SellerProfile).where(SellerProfile.user_id == user.id))
    return SellerProfileOut.model_validate(seller) if seller else None


@router.get("/sellers/inbox")
def seller_inbox(user: CurrentUser, db: Db) -> list[InboxPool]:
    seller = verified_seller(user, db)
    buyers = select(func.count()).where(Membership.pool_id == Pool.id).scalar_subquery()
    cover = (
        select(PoolFile.stored_name)
        .where(PoolFile.pool_id == Pool.id, PoolFile.kind == FileKind.cover)
        .order_by(PoolFile.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    offered = (
        select(SellerOffer.amount_rupees)
        .where(SellerOffer.pool_id == Pool.id, SellerOffer.seller_id == seller.id)
        .scalar_subquery()
    )
    rows = db.execute(
        select(Pool, buyers, cover, offered)
        .where(
            Pool.status == PoolStatus.ready,
            func.lower(Pool.city) == seller.city.lower(),
            Pool.category.in_(seller.categories),
        )
        .order_by(Pool.created_at.desc())
        .limit(INBOX_SIZE)
    ).all()
    return [
        InboxPool(
            pool_id=pool.id,
            title=pool.title,
            category=pool.category,
            city=pool.city,
            buyers=count,
            cover_url=public_file_url(stored) if stored else None,
            my_offer_rupees=amount,
        )
        for pool, count, stored, amount in rows
    ]


@router.put("/pools/{pool_id}/offers/mine")
def make_offer(pool_id: int, body: OfferCreate, user: CurrentUser, db: Db) -> OfferOut:
    seller = verified_seller(user, db)
    pool = pool_or_404(pool_id, db, lock=True)
    matches = pool.city.lower() == seller.city.lower() and pool.category.value in seller.categories
    if pool.status != PoolStatus.ready or not matches:
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool isn't open to your offer")
    rate_limits.enforce(
        db,
        f"offer:{seller.id}",
        settings.seller_offers_per_day,
        rate_limits.DAY,
        "You've sent the most offers allowed today. Try again tomorrow.",
    )
    values = {"amount_rupees": body.amount_rupees, "terms": body.terms}
    updated = db.execute(
        insert(SellerOffer)
        .values(pool_id=pool_id, seller_id=seller.id, **values)
        .on_conflict_do_update(index_elements=["pool_id", "seller_id"], set_=values)
        .returning(SellerOffer.created_at)
    ).one()
    db.add(
        Message(
            pool_id=pool_id,
            is_ai=True,
            kind=MessageKind.offer,
            body=f"{seller.business_name}, a verified seller, sent the group an offer of Rs {body.amount_rupees}.",
        )
    )
    db.commit()
    return OfferOut(business_name=seller.business_name, created_at=updated.created_at, **values)


@router.get("/pools/{pool_id}/offers")
def list_offers(pool_id: int, user: CurrentUser, db: Db) -> list[OfferOut]:
    require_member(pool_id, user.id, db)
    rows = db.execute(
        select(SellerOffer, SellerProfile.business_name)
        .join(SellerProfile, SellerProfile.id == SellerOffer.seller_id)
        .where(SellerOffer.pool_id == pool_id)
        .order_by(SellerOffer.amount_rupees)
    ).all()
    return [
        OfferOut(
            business_name=name,
            amount_rupees=offer.amount_rupees,
            terms=offer.terms,
            created_at=offer.created_at,
        )
        for offer, name in rows
    ]


def outcome_summary(pool_id: int, user_id: int, db: Session) -> OutcomeSummary:
    outcomes = db.scalars(select(PoolOutcome).where(PoolOutcome.pool_id == pool_id)).all()
    mine = next((item.bought for item in outcomes if item.user_id == user_id), None)
    return OutcomeSummary(
        reported=len(outcomes),
        bought=sum(item.bought for item in outcomes),
        total_saved_rupees=sum(item.saved_rupees or 0 for item in outcomes),
        mine=mine,
    )


@router.get("/pools/{pool_id}/outcomes")
def get_outcomes(pool_id: int, user: CurrentUser, db: Db) -> OutcomeSummary:
    require_member(pool_id, user.id, db)
    return outcome_summary(pool_id, user.id, db)


@router.put("/pools/{pool_id}/outcomes/mine")
def report_outcome(pool_id: int, body: OutcomeUpdate, user: CurrentUser, db: Db) -> OutcomeSummary:
    pool = require_member(pool_id, user.id, db)
    if pool.status == PoolStatus.open:
        raise HTTPException(status.HTTP_409_CONFLICT, "You can report this once the group is ready")
    values = {
        "bought": body.bought,
        "final_price_rupees": body.final_price_rupees if body.bought else None,
        "saved_rupees": body.saved_rupees if body.bought else None,
    }
    previous = db.get(PoolOutcome, (pool_id, user.id))
    db.execute(
        insert(PoolOutcome)
        .values(pool_id=pool_id, user_id=user.id, **values)
        .on_conflict_do_update(index_elements=["pool_id", "user_id"], set_=values)
    )
    # A final price joins the city's record once, however often the answer is changed.
    if values["final_price_rupees"] and not (previous and previous.final_price_rupees):
        db.add(
            SharedQuote(
                user_id=user.id,
                pool_id=pool_id,
                category=pool.category,
                item=pool.title,
                city=pool.city,
                amount_rupees=values["final_price_rupees"],
                kind=QuoteKind.final,
            )
        )
    db.commit()
    return outcome_summary(pool_id, user.id, db)
