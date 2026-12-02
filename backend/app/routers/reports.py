from fastapi import APIRouter, HTTPException, Response, status

from app import rate_limits, reports
from app.config import API_PREFIX, settings
from app.lookups import pool_or_404
from app.models import PoolStatus, SellerReport
from app.routers.chat import require_member
from app.schemas import ReportOut
from app.security import CurrentUser, Db

router = APIRouter(tags=["reports"])


@router.post("/pools/{pool_id}/reports", status_code=status.HTTP_202_ACCEPTED)
def start_report(pool_id: int, response: Response, user: CurrentUser, db: Db) -> ReportOut:
    require_member(pool_id, user.id, db)
    if not reports.research_available():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Seller research isn't set up yet")
    # The row lock keeps two people from starting two paid runs at once.
    pool = pool_or_404(pool_id, db, lock=True)
    if pool.status == PoolStatus.closed:
        raise HTTPException(status.HTTP_409_CONFLICT, "This pool is closed")
    rate_limits.enforce(
        db,
        f"report:{user.id}",
        settings.reports_per_day,
        rate_limits.DAY,
        "You've started the most reports allowed today. Try again tomorrow.",
    )
    try:
        report = reports.start(pool, db)
    except reports.ReportUnavailable as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    db.commit()
    response.headers["Location"] = f"{API_PREFIX}/pools/{pool_id}/reports/{report.id}"
    return ReportOut.model_validate(report)


@router.get("/pools/{pool_id}/reports/{report_id}")
def get_report(pool_id: int, report_id: int, user: CurrentUser, db: Db) -> ReportOut:
    require_member(pool_id, user.id, db)
    report = db.get(SellerReport, report_id)
    if report is None or report.pool_id != pool_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    return ReportOut.model_validate(report)
