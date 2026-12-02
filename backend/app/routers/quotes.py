from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app import quote_ai, rate_limits
from app.config import API_PREFIX, settings
from app.models import Category, FileKind, Membership, Pool, QuoteKind, SellerReport, SharedQuote
from app.quote_ai import CheckedQuote, CoachAdvice
from app.routers.chat import require_member
from app.routers.files import detect_type
from app.schemas import (
    CoachRequest,
    QuoteSummary,
    SharedQuoteCreate,
    SharedQuoteOut,
    SharedQuotesOut,
)
from app.security import CurrentUser, Db

router = APIRouter(tags=["quotes"])

MB = 1024 * 1024
MAX_IMAGE_BYTES = 5 * MB
MAX_PDF_BYTES = 20 * MB
COACH_PRICES = 12
UNAVAILABLE = "Toli AI can't do this right now. Try again in a little while."


def quote_filter(query: Select, category: Category | None, city: str | None, q: str | None) -> Select:
    if category:
        query = query.where(SharedQuote.category == category)
    if city and city.strip():
        query = query.where(func.lower(SharedQuote.city) == city.strip().lower())
    if q and q.strip():
        query = query.where(SharedQuote.item.icontains(q.strip(), autoescape=True))
    return query


def to_out(quote: SharedQuote, user_id: int) -> SharedQuoteOut:
    return SharedQuoteOut(
        id=quote.id,
        category=quote.category,
        item=quote.item,
        city=quote.city,
        seller_name=quote.seller_name,
        amount_rupees=quote.amount_rupees,
        kind=quote.kind,
        mine=quote.user_id == user_id,
        created_at=quote.created_at,
    )


@router.post("/quotes/check")
def check_quote(
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
    db: Db,
    category: Annotated[Category | None, Form()] = None,
) -> CheckedQuote:
    rate_limits.enforce(
        db,
        f"quote-check:{user.id}",
        settings.quote_checks_per_day,
        rate_limits.DAY,
        "You've checked the most quotes allowed today. Try again tomorrow.",
    )
    data = file.file.read(MAX_PDF_BYTES + 1)
    head = data[:16]
    detected = detect_type(head, FileKind.document) or detect_type(head, FileKind.photo)
    if detected is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Use a photo or a PDF of the quote")
    media_type = detected[0]
    limit = MAX_PDF_BYTES if media_type == "application/pdf" else MAX_IMAGE_BYTES
    if len(data) > limit:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"This file can be up to {limit // MB} MB")
    # The model can take many seconds, so no transaction stays open while it runs.
    db.commit()
    try:
        return quote_ai.check_quote(data, media_type, category.value if category else None)
    except quote_ai.AiUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE) from error


@router.get("/quotes")
def list_quotes(
    user: CurrentUser,
    db: Db,
    category: Category | None = None,
    city: str | None = None,
    q: str | None = None,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> SharedQuotesOut:
    amount = SharedQuote.amount_rupees
    summary = db.execute(
        quote_filter(
            select(
                func.count(),
                func.min(amount),
                func.percentile_disc(0.5).within_group(amount),
                func.max(amount),
            ),
            category,
            city,
            q,
        )
    ).one()
    rows = db.scalars(
        quote_filter(select(SharedQuote), category, city, q)
        .order_by(SharedQuote.created_at.desc(), SharedQuote.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return SharedQuotesOut(
        summary=QuoteSummary(
            count=summary[0], lowest_rupees=summary[1], median_rupees=summary[2], highest_rupees=summary[3]
        ),
        items=[to_out(quote, user.id) for quote in rows],
    )


@router.post("/quotes", status_code=status.HTTP_201_CREATED)
def share_quote(body: SharedQuoteCreate, response: Response, user: CurrentUser, db: Db) -> SharedQuoteOut:
    if body.pool_id is not None:
        require_member(body.pool_id, user.id, db)
    rate_limits.enforce(
        db,
        f"shared-quote:{user.id}",
        settings.shared_quotes_per_day,
        rate_limits.DAY,
        "You've shared the most prices allowed today. Try again tomorrow.",
    )
    quote = SharedQuote(user_id=user.id, **body.model_dump())
    db.add(quote)
    db.commit()
    response.headers["Location"] = f"{API_PREFIX}/quotes/{quote.id}"
    return to_out(quote, user.id)


@router.delete("/quotes/{quote_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quote(quote_id: int, user: CurrentUser, db: Db) -> None:
    quote = db.get(SharedQuote, quote_id)
    if quote is None or quote.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Price not found")
    db.delete(quote)
    db.commit()


def report_notes(pool_id: int, db: Session) -> list[str]:
    report = db.scalar(
        select(SellerReport)
        .where(SellerReport.pool_id == pool_id, SellerReport.finished_at.is_not(None))
        .order_by(SellerReport.id.desc())
        .limit(1)
    )
    if report is None:
        return []
    notes = []
    for seller in report.sellers:
        prices = ", ".join(price["amount"] for price in seller.get("prices", []) if price.get("scope") == "seller")
        notes.append(f"{seller['name']}: {prices or 'no price found'}")
    return notes


@router.post("/quotes/coach")
def coach(body: CoachRequest, user: CurrentUser, db: Db) -> CoachAdvice:
    if body.pool_id is not None:
        require_member(body.pool_id, user.id, db)
    rate_limits.enforce(
        db,
        f"coach:{user.id}",
        settings.coach_per_day,
        timedelta(days=1),
        "You've asked for the most advice allowed today. Try again tomorrow.",
    )
    similar = db.scalars(
        quote_filter(select(SharedQuote), body.category, body.city, None)
        .order_by(SharedQuote.created_at.desc())
        .limit(COACH_PRICES)
    ).all()
    known = [
        f"{quote.item}: Rs {quote.amount_rupees} ({'final price paid' if quote.kind == QuoteKind.final else 'quote'})"
        for quote in similar
    ]
    notes = report_notes(body.pool_id, db) if body.pool_id else []
    buyers = None
    if body.pool_id:
        buyers = db.scalar(select(func.count()).where(Membership.pool_id == body.pool_id))
        title = db.scalar(select(Pool.title).where(Pool.id == body.pool_id))
    details = [f"Buying: {body.item}", f"Category: {body.category.value}", f"City: {body.city}"]
    if body.seller_name:
        details.append(f"Talking to: {body.seller_name}")
    if body.offer_rupees:
        details.append(f"Current offer: Rs {body.offer_rupees}")
    if buyers:
        details.append(f"Part of the group '{title}' with {buyers} buyers")
    db.commit()
    try:
        return quote_ai.coach("\n".join(details), known, notes)
    except quote_ai.AiUnavailable as error:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE) from error
