from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

from app.models import Category, FileKind, MessageKind, PoolStatus, QuoteKind, ReportStatus, SellerStatus

Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9]\d{7,14}$")]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class OtpRequest(BaseModel):
    phone: Phone


class OtpVerify(BaseModel):
    phone: Phone
    code: Annotated[str, StringConstraints(min_length=4, max_length=8)]


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    phone: str
    name: str


class UserUpdate(BaseModel):
    name: ShortText


class PoolCreate(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] = ""
    category: Category
    city: ShortText
    target_size: int = Field(ge=2, le=1000)
    deadline: AwareDatetime | None = None


class PoolOut(BaseModel):
    id: int
    title: str
    description: str
    category: Category
    city: str
    target_size: int
    deadline: datetime | None
    status: PoolStatus
    share_code: str
    creator_id: int
    creator_name: str
    member_count: int
    joined: bool
    muted: bool
    member_preview: list[str]
    cover_url: str | None
    photo_urls: list[str]
    document_count: int
    created_at: datetime


class PoolPreview(BaseModel):
    """What someone sees from a shared link before signing up."""

    id: int
    title: str
    category: Category
    city: str
    target_size: int
    status: PoolStatus
    member_count: int
    creator_name: str
    deadline: datetime | None
    cover_url: str | None


class PoolFileOut(BaseModel):
    id: int
    kind: FileKind
    filename: str
    size: int


class DocumentLink(BaseModel):
    url: str


class MemberOut(BaseModel):
    id: int
    name: str
    is_creator: bool
    completed_pools: int


Rupees = Annotated[int, Field(gt=0, le=100_000_000_000)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class SharedQuoteCreate(BaseModel):
    pool_id: int | None = None
    category: Category
    item: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    city: ShortText
    seller_name: OptionalText | None = None
    amount_rupees: Rupees
    kind: QuoteKind


class SharedQuoteOut(BaseModel):
    id: int
    category: Category
    item: str
    city: str
    seller_name: str | None
    amount_rupees: int
    kind: QuoteKind
    mine: bool
    created_at: datetime


class QuoteSummary(BaseModel):
    count: int
    lowest_rupees: int | None
    median_rupees: int | None
    highest_rupees: int | None


class SharedQuotesOut(BaseModel):
    summary: QuoteSummary
    items: list[SharedQuoteOut]


class CoachRequest(BaseModel):
    pool_id: int | None = None
    category: Category
    item: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    city: ShortText
    seller_name: OptionalText | None = None
    offer_rupees: Rupees | None = None


class OutcomeUpdate(BaseModel):
    bought: bool
    final_price_rupees: Rupees | None = None
    saved_rupees: Annotated[int, Field(ge=0, le=100_000_000_000)] | None = None


class OutcomeSummary(BaseModel):
    reported: int
    bought: int
    total_saved_rupees: int
    mine: bool | None


class SellerApply(BaseModel):
    business_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    city: ShortText
    categories: Annotated[list[Category], Field(min_length=1, max_length=8)]
    gst_number: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[0-9A-Z]{15}$")] | None = None


class SellerProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    business_name: str
    city: str
    categories: list[Category]
    status: SellerStatus


class InboxPool(BaseModel):
    """What a seller sees. It holds no names, numbers or chat."""

    pool_id: int
    title: str
    category: Category
    city: str
    buyers: int
    cover_url: str | None
    my_offer_rupees: int | None


class OfferCreate(BaseModel):
    amount_rupees: Rupees
    terms: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


class OfferOut(BaseModel):
    business_name: str
    amount_rupees: int
    terms: str
    created_at: datetime


class CityOut(BaseModel):
    city: str
    pool_count: int


class SellerDraftOut(BaseModel):
    body: str


class MuteUpdate(BaseModel):
    muted: bool


class MessageCreate(BaseModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class MessageOut(BaseModel):
    id: int
    pool_id: int
    user_id: int | None
    author_name: str
    is_ai: bool
    kind: MessageKind
    report_id: int | None
    body: str
    created_at: datetime


class RatingOut(BaseModel):
    platform: str
    value: float
    scale: int
    review_count: int | None
    source_url: str


class PriceOut(BaseModel):
    item: str
    amount: str
    note: str | None
    scope: Literal["seller", "market"] = "market"
    source_url: str


class ReviewPointOut(BaseModel):
    point: str
    seller_site: bool = False
    source_url: str


class SellerOut(BaseModel):
    name: str
    kind: str
    area: str | None
    website: str | None
    ratings: list[RatingOut]
    prices: list[PriceOut]
    praise: list[ReviewPointOut]
    complaints: list[ReviewPointOut]


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    pool_id: int
    status: ReportStatus
    summary: str
    sellers: list[SellerOut]
    created_at: datetime
    finished_at: datetime | None


class ReadUpdate(BaseModel):
    last_id: int = Field(ge=0)


class ChatOut(BaseModel):
    pool: PoolOut
    last_message: MessageOut | None
    unread_count: int


class NotificationOut(BaseModel):
    id: int
    kind: Literal["join", "ready", "nudge", "answer", "mention", "report"]
    actor_name: str | None
    pool_id: int
    pool_title: str
    member_count: int
    target_size: int
    unread: bool
    created_at: datetime
