import secrets

from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app import rate_limits
from app.config import settings
from app.models import User
from app.schemas import OtpRequest, OtpVerify, TokenOut, UserOut, UserUpdate
from app.security import CurrentUser, Db, create_token

router = APIRouter(tags=["auth"])

HOUR = timedelta(hours=1)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def require_otp_configured() -> str:
    if not settings.dev_otp:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in is not available yet")
    return settings.dev_otp


@router.post("/auth/request-otp", status_code=status.HTTP_202_ACCEPTED)
def request_otp(body: OtpRequest, request: Request, db: Db) -> dict[str, str]:
    require_otp_configured()
    message = "Too many codes requested. Try again in an hour."
    rate_limits.enforce(
        db, f"otp-request:{body.phone}", settings.otp_requests_per_phone, HOUR, message
    )
    rate_limits.enforce(
        db, f"otp-request-ip:{client_ip(request)}", settings.otp_requests_per_ip, HOUR, message
    )
    db.commit()
    # An SMS provider sends the code from here once one is connected.
    return {"status": "sent"}


@router.post("/auth/verify-otp")
def verify_otp(body: OtpVerify, request: Request, db: Db) -> TokenOut:
    expected = require_otp_configured()
    window = timedelta(minutes=settings.otp_failure_window_minutes)
    phone_key = f"otp-failure:{body.phone}"
    ip_key = f"otp-failure-ip:{client_ip(request)}"
    # Checked before the code, so a right guess during a lockout reveals nothing.
    if rate_limits.blocked(db, phone_key, settings.otp_failures_per_phone, window) or (
        rate_limits.blocked(db, ip_key, settings.otp_failures_per_ip, window)
    ):
        raise rate_limits.too_many("Too many wrong codes. Try again in 15 minutes.", window)
    if not secrets.compare_digest(body.code, expected):
        rate_limits.record(db, phone_key)
        rate_limits.record(db, ip_key)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong code")
    rate_limits.clear(db, phone_key)

    # Two first sign-ins at once both reach here, and the database lets one of them win.
    db.execute(insert(User).values(phone=body.phone).on_conflict_do_nothing(index_elements=["phone"]))
    user = db.scalar(select(User).where(User.phone == body.phone))
    db.commit()
    return TokenOut(access_token=create_token(user))


@router.post("/auth/logout-all", status_code=status.HTTP_204_NO_CONTENT)
def logout_all(user: CurrentUser, db: Db) -> None:
    user.token_version += 1
    db.commit()


@router.get("/me")
def get_me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("/me")
def update_me(body: UserUpdate, user: CurrentUser, db: Db) -> UserOut:
    user.name = body.name
    db.commit()
    return UserOut.model_validate(user)
