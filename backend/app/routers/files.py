import re
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated
from urllib.parse import unquote

import jwt
from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from app import rate_limits
from app.config import API_PREFIX, settings
from app.lookups import pool_or_404
from app.db import utcnow
from app.models import FileKind, Pool, PoolFile
from app.routers.chat import require_member
from app.schemas import DocumentLink, PoolFileOut
from app.security import CurrentUser, Db

router = APIRouter(tags=["files"])

MB = 1024 * 1024
MAX_IMAGE_BYTES = 10 * MB
MAX_DOCUMENT_BYTES = 50 * MB
MAX_FILES = {FileKind.photo: 8, FileKind.document: 5}
LINK_MINUTES = 5
LINK_PURPOSE = "pool-document"

# File types come from the bytes, because the name and type a phone sends can say anything.
IMAGE_SIGNATURES = {
    b"\xff\xd8\xff": ("image/jpeg", ".jpg"),
    b"\x89PNG\r\n\x1a\n": ("image/png", ".png"),
}


def detect_type(head: bytes, kind: FileKind) -> tuple[str, str] | None:
    if kind == FileKind.document:
        return ("application/pdf", ".pdf") if head.startswith(b"%PDF-") else None
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp", ".webp"
    for signature, detected in IMAGE_SIGNATURES.items():
        if head.startswith(signature):
            return detected
    return None


def clean_filename(name: str | None, fallback: str) -> str:
    # Expo percent-encodes file names. Decode first, so encoded slashes get removed too.
    # Only the last path part, without control characters that could break a header.
    base = re.split(r"[\\/]", unquote(name or ""))[-1]
    return re.sub(r"[^\w .()\-]", "_", base).strip()[:160] or fallback


def stored_path(stored_name: str) -> Path:
    return Path(settings.upload_dir) / stored_name


def file_response(item: PoolFile) -> FileResponse:
    path = stored_path(item.stored_name)
    if not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    return FileResponse(
        path,
        media_type=item.content_type,
        filename=item.filename,
        content_disposition_type="inline",
        headers={"X-Content-Type-Options": "nosniff"},
    )


@router.post("/pools/{pool_id}/files", status_code=status.HTTP_201_CREATED)
def upload_file(
    pool_id: int,
    kind: Annotated[FileKind, Form()],
    file: Annotated[UploadFile, File()],
    response: Response,
    user: CurrentUser,
    db: Db,
) -> PoolFileOut:
    # The row lock keeps two uploads at once from passing the limit together.
    pool = pool_or_404(pool_id, db, lock=True)
    if pool.creator_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who started this pool can add files")

    rate_limits.enforce(
        db,
        f"upload:{user.id}",
        settings.uploads_per_day,
        rate_limits.DAY,
        "You've uploaded the most files allowed today. Try again tomorrow.",
    )

    limit = MAX_DOCUMENT_BYTES if kind == FileKind.document else MAX_IMAGE_BYTES
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, f"Files can be up to {limit // MB} MB"
        )
    detected = detect_type(data[:16], kind)
    if detected is None:
        expected = "a PDF" if kind == FileKind.document else "a JPEG, PNG or WebP photo"
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"This file needs to be {expected}")

    uploaded_today = db.scalar(
        select(func.coalesce(func.sum(PoolFile.size), 0))
        .join(Pool, Pool.id == PoolFile.pool_id)
        .where(Pool.creator_id == user.id, PoolFile.created_at > utcnow() - rate_limits.DAY)
    )
    if uploaded_today + len(data) > settings.upload_mb_per_day * MB:
        raise rate_limits.too_many("You've reached today's upload limit. Try again tomorrow.", rate_limits.DAY)

    # A new group picture replaces the last one, so only the others have a limit.
    if kind != FileKind.cover:
        count = db.scalar(
            select(func.count()).where(PoolFile.pool_id == pool_id, PoolFile.kind == kind)
        )
        if count >= MAX_FILES[kind]:
            raise HTTPException(status.HTTP_409_CONFLICT, f"A pool can have {MAX_FILES[kind]} of these")

    content_type, extension = detected
    stored_name = f"{secrets.token_urlsafe(24)}{extension}"
    directory = Path(settings.upload_dir)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / stored_name).write_bytes(data)

    item = PoolFile(
        pool_id=pool_id,
        kind=kind,
        filename=clean_filename(file.filename, f"file{extension}"),
        content_type=content_type,
        size=len(data),
        stored_name=stored_name,
    )
    db.add(item)
    db.commit()
    response.headers["Location"] = f"{API_PREFIX}/pools/{pool_id}/documents/{item.id}"
    return PoolFileOut(id=item.id, kind=item.kind, filename=item.filename, size=item.size)


@router.get("/public/files/{stored_name}")
def get_public_file(stored_name: str, db: Db) -> FileResponse:
    item = db.scalar(select(PoolFile).where(PoolFile.stored_name == stored_name))
    # A document is never served from here, even with its name.
    if item is None or item.kind == FileKind.document:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    return file_response(item)


@router.get("/pools/{pool_id}/documents")
def list_documents(pool_id: int, user: CurrentUser, db: Db) -> list[PoolFileOut]:
    require_member(pool_id, user.id, db)
    items = db.scalars(
        select(PoolFile)
        .where(PoolFile.pool_id == pool_id, PoolFile.kind == FileKind.document)
        .order_by(PoolFile.id)
    )
    return [
        PoolFileOut(id=item.id, kind=item.kind, filename=item.filename, size=item.size)
        for item in items
    ]


@router.post("/pools/{pool_id}/documents/{file_id}/link")
def document_link(pool_id: int, file_id: int, user: CurrentUser, db: Db) -> DocumentLink:
    require_member(pool_id, user.id, db)
    item = db.get(PoolFile, file_id)
    if item is None or item.pool_id != pool_id or item.kind != FileKind.document:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    # A phone's document viewer can't send the sign-in header, so it gets a short-lived link.
    token = jwt.encode(
        {
            "purpose": LINK_PURPOSE,
            "file": item.id,
            "exp": datetime.now(UTC) + timedelta(minutes=LINK_MINUTES),
        },
        settings.jwt_secret,
        algorithm="HS256",
    )
    return DocumentLink(url=f"/public/documents/{token}")


@router.get("/public/documents/{token}")
def get_document(token: str, db: Db) -> FileResponse:
    invalid = HTTPException(status.HTTP_404_NOT_FOUND, "This link has expired")
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.InvalidTokenError as error:
        raise invalid from error
    if claims.get("purpose") != LINK_PURPOSE:
        raise invalid
    item = db.get(PoolFile, claims.get("file"))
    if item is None or item.kind != FileKind.document:
        raise invalid
    return file_response(item)
