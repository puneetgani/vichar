import asyncio
import logging
from datetime import timedelta

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app import ai, rate_limits, research
from app.config import settings
from app.db import SessionLocal, utcnow
from app.models import Message, MessageKind, Pool, ReportStatus, SellerReport

logger = logging.getLogger(__name__)

# A run that outlives this died with its worker, so another worker picks it up.
STALE_AFTER = timedelta(minutes=30)
MAX_ATTEMPTS = 2
WORKER_IDLE_SECONDS = 5


class ReportUnavailable(Exception):
    pass


def research_available() -> bool:
    return ai.client() is not None


def start(pool: Pool, db: Session) -> SellerReport:
    """Queues a report for a worker. The caller holds the pool's row lock and commits."""
    latest = db.scalar(
        select(SellerReport)
        .where(SellerReport.pool_id == pool.id)
        .order_by(SellerReport.id.desc())
        .limit(1)
    )
    if latest is not None and latest.status in (ReportStatus.queued, ReportStatus.running):
        raise ReportUnavailable("Toli AI is already researching sellers for this pool")
    if (
        latest is not None
        and latest.status == ReportStatus.ready
        and utcnow() - latest.created_at < timedelta(hours=settings.research_cooldown_hours)
    ):
        raise ReportUnavailable("This pool already has a recent report. Try again tomorrow.")

    report = SellerReport(pool_id=pool.id)
    db.add(report)
    db.flush()
    db.add(
        Message(
            pool_id=pool.id,
            is_ai=True,
            body="I'm researching sellers for this pool. I'll share the report here when it's done.",
        )
    )
    return report


def start_when_ready(pool: Pool, db: Session) -> None:
    if not research_available():
        return
    # Filled pools share the creator's daily allowance, so fake pools can't run up the bill.
    if not rate_limits.hit(
        db, f"report:{pool.creator_id}", settings.reports_per_day, rate_limits.DAY
    ):
        logger.info("Skipped research for pool %s: daily limit reached", pool.id)
        return
    try:
        start(pool, db)
    except ReportUnavailable:
        logger.info("Skipped research for pool %s", pool.id)


def fail(report: SellerReport, db: Session) -> None:
    report.status = ReportStatus.failed
    report.finished_at = utcnow()
    db.add(
        Message(
            pool_id=report.pool_id,
            is_ai=True,
            body="I couldn't find sellers with details I can source. Use Research sellers to try again.",
        )
    )


def claim_next(db: Session) -> int | None:
    """Takes the oldest waiting report. SKIP LOCKED keeps workers from taking the same one."""
    stale = utcnow() - STALE_AFTER
    while True:
        report = db.scalar(
            select(SellerReport)
            .where(
                or_(
                    SellerReport.status == ReportStatus.queued,
                    and_(SellerReport.status == ReportStatus.running, SellerReport.claimed_at < stale),
                )
            )
            .order_by(SellerReport.created_at)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if report is None:
            db.commit()
            return None
        if report.attempts >= MAX_ATTEMPTS:
            # Each attempt costs money, so a report that keeps dying isn't retried forever.
            fail(report, db)
            db.commit()
            continue
        report.status = ReportStatus.running
        report.claimed_at = utcnow()
        report.attempts += 1
        db.commit()
        return report.id


def run_report(report_id: int) -> None:
    with SessionLocal() as db:
        report = db.get(SellerReport, report_id)
        if report is None:
            return
        pool = db.get(Pool, report.pool_id)
        if pool is None:
            return
        title, category, city = pool.title, pool.category.value, pool.city
        db.commit()

        try:
            summary, sellers = research.run(title, category, city)
        except Exception:
            logger.exception("Seller research failed for report %s", report_id)
            summary, sellers = "", []

        # The pool may have been deleted during the research, which takes minutes.
        db.expire_all()
        if db.get(SellerReport, report_id) is None:
            return

        if not sellers:
            fail(report, db)
            db.commit()
            return
        report.finished_at = utcnow()
        report.status = ReportStatus.ready
        report.summary = summary or f"I found {len(sellers)} sellers with published details."
        report.sellers = sellers
        db.add(
            Message(
                pool_id=report.pool_id,
                is_ai=True,
                kind=MessageKind.report,
                report_id=report.id,
                body=report.summary,
            )
        )
        db.commit()


def run_next() -> bool:
    with SessionLocal() as db:
        report_id = claim_next(db)
    if report_id is None:
        return False
    run_report(report_id)
    return True


def run_pending() -> int:
    finished = 0
    while run_next():
        finished += 1
    return finished


async def report_worker() -> None:
    while True:
        try:
            ran = await asyncio.to_thread(run_next)
        except Exception:
            logger.exception("Report worker failed")
            ran = False
        if not ran:
            await asyncio.sleep(WORKER_IDLE_SECONDS)
