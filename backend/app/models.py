import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    String,
    Text,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, utcnow


class Category(str, enum.Enum):
    car = "car"
    flat = "flat"
    two_wheeler = "two_wheeler"
    solar = "solar"
    materials = "materials"
    farm = "farm"
    other = "other"


class PoolStatus(str, enum.Enum):
    open = "open"
    ready = "ready"
    closed = "closed"


class MessageKind(str, enum.Enum):
    chat = "chat"
    join = "join"
    ready = "ready"
    nudge = "nudge"
    report = "report"
    offer = "offer"


class QuoteKind(str, enum.Enum):
    quote = "quote"
    final = "final"


class SellerStatus(str, enum.Enum):
    pending = "pending"
    verified = "verified"
    rejected = "rejected"


class FileKind(str, enum.Enum):
    cover = "cover"
    photo = "photo"
    document = "document"


class ReportStatus(str, enum.Enum):
    queued = "queued"
    running = "running"
    ready = "ready"
    failed = "failed"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    phone: Mapped[str] = mapped_column(String(16), unique=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    notifications_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Raising this signs the user out everywhere, because older tokens stop matching.
    token_version: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Pool(Base):
    __tablename__ = "pools"
    __table_args__ = (
        CheckConstraint("target_size >= 2", name="pool_target_size_min"),
        # Search matches anywhere in the title, which only a trigram index can serve.
        Index(
            "ix_pools_title_trgm",
            "title",
            postgresql_using="gin",
            postgresql_ops={"title": "gin_trgm_ops"},
        ),
        Index("ix_pools_lower_city", text("lower(city)")),
        # The Explore feed: pools still running, newest first.
        Index(
            "ix_pools_active_newest",
            text("created_at DESC"),
            text("id DESC"),
            postgresql_where=text("status <> 'closed'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[Category] = mapped_column(Enum(Category, name="pool_category"))
    city: Mapped[str] = mapped_column(String(80))
    target_size: Mapped[int]
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[PoolStatus] = mapped_column(
        Enum(PoolStatus, name="pool_status"), default=PoolStatus.open
    )
    share_code: Mapped[str] = mapped_column(String(16), unique=True)
    # Claimed before a nudge is sent, so two workers can't both pay for the same one.
    nudge_claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Membership(Base):
    __tablename__ = "memberships"
    # The primary key starts with pool_id, so it can't find one person's pools.
    __table_args__ = (Index("ix_memberships_user_id_pool_id", "user_id", "pool_id"),)

    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_read_id: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    muted: Mapped[bool] = mapped_column(default=False, server_default=false())


class SharedQuote(Base):
    """A price someone chose to share. user_id stays private and is never returned."""

    __tablename__ = "shared_quotes"
    __table_args__ = (
        CheckConstraint("amount_rupees > 0", name="shared_quote_amount_positive"),
        Index("ix_shared_quotes_category_lower_city", "category", text("lower(city)")),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    pool_id: Mapped[int | None] = mapped_column(ForeignKey("pools.id", ondelete="SET NULL"), index=True)
    category: Mapped[Category] = mapped_column(Enum(Category, name="pool_category"))
    item: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(80))
    seller_name: Mapped[str | None] = mapped_column(String(120))
    amount_rupees: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[QuoteKind] = mapped_column(Enum(QuoteKind, name="quote_kind"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PoolOutcome(Base):
    __tablename__ = "pool_outcomes"

    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    bought: Mapped[bool]
    final_price_rupees: Mapped[int | None] = mapped_column(BigInteger)
    saved_rupees: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SellerProfile(Base):
    __tablename__ = "seller_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    business_name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(80))
    categories: Mapped[list] = mapped_column(JSONB)
    gst_number: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[SellerStatus] = mapped_column(
        Enum(SellerStatus, name="seller_status"), default=SellerStatus.pending
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SellerOffer(Base):
    __tablename__ = "seller_offers"

    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"), primary_key=True)
    seller_id: Mapped[int] = mapped_column(
        ForeignKey("seller_profiles.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    amount_rupees: Mapped[int] = mapped_column(BigInteger)
    terms: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RateEvent(Base):
    __tablename__ = "rate_events"
    __table_args__ = (
        Index("ix_rate_events_key_created_at", "key", "created_at"),
        Index("ix_rate_events_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    key: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PoolFile(Base):
    __tablename__ = "pool_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"), index=True)
    kind: Mapped[FileKind] = mapped_column(Enum(FileKind, name="file_kind"))
    filename: Mapped[str] = mapped_column(String(160))
    content_type: Mapped[str] = mapped_column(String(40))
    size: Mapped[int]
    # A random name, so nobody can guess a link or reach a path from the upload's own name.
    stored_name: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SellerReport(Base):
    __tablename__ = "seller_reports"
    __table_args__ = (Index("ix_seller_reports_status_created_at", "status", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"), index=True)
    status: Mapped[ReportStatus] = mapped_column(
        Enum(ReportStatus, name="report_status"), default=ReportStatus.queued
    )
    # When a worker took the job, so a job it never finished can be picked up again.
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    summary: Mapped[str] = mapped_column(Text, default="")
    sellers: Mapped[list] = mapped_column(JSONB, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_pool_id_id", "pool_id", "id"),
        Index("ix_messages_pool_id_created_at", "pool_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    pool_id: Mapped[int] = mapped_column(ForeignKey("pools.id", ondelete="CASCADE"))
    # Null for AI messages.
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    is_ai: Mapped[bool] = mapped_column(default=False)
    kind: Mapped[MessageKind] = mapped_column(
        Enum(MessageKind, name="message_kind"), default=MessageKind.chat, server_default="chat"
    )
    # Who an AI reply answers, so they can be told about it.
    reply_to_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    report_id: Mapped[int | None] = mapped_column(
        ForeignKey("seller_reports.id", ondelete="SET NULL"), index=True
    )
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
