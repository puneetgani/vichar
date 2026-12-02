"""Marks a seller as checked, after a person has reviewed the business.

Run from backend/: `uv run python -m scripts.verify_seller +919800000001`.
Add `--reject` to turn an application down.
"""

import sys

from sqlalchemy import select

from app.db import SessionLocal
from app.models import SellerProfile, SellerStatus, User


def main(phone: str, reject: bool) -> None:
    with SessionLocal() as db:
        seller = db.scalar(
            select(SellerProfile)
            .join(User, User.id == SellerProfile.user_id)
            .where(User.phone == phone)
        )
        if seller is None:
            raise SystemExit("No seller application for that number.")
        seller.status = SellerStatus.rejected if reject else SellerStatus.verified
        db.commit()
        print(f"{seller.business_name}: {seller.status.value}")


if __name__ == "__main__":
    main(sys.argv[1], "--reject" in sys.argv)
