from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import Pool


def pool_or_404(pool_id: int, db: Session, lock: bool = False) -> Pool:
    pool = db.get(Pool, pool_id, with_for_update=lock)
    if pool is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pool not found")
    return pool
