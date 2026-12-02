"""report job queue

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new enum value can't be added inside a transaction that also uses it.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE report_status ADD VALUE IF NOT EXISTS 'queued' BEFORE 'running'")
    op.add_column("seller_reports", sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("seller_reports", sa.Column("attempts", sa.Integer(), server_default="0", nullable=False))
    op.create_index("ix_seller_reports_status_created_at", "seller_reports", ["status", "created_at"])
    # Reports already running have no worker, so a worker can collect them right away.
    op.execute("UPDATE seller_reports SET claimed_at = created_at WHERE status = 'running'")


def downgrade() -> None:
    # Postgres can't remove an enum value, so 'queued' stays. It has no effect on older code.
    op.execute("UPDATE seller_reports SET status = 'failed' WHERE status = 'queued'")
    op.drop_index("ix_seller_reports_status_created_at", table_name="seller_reports")
    op.drop_column("seller_reports", "attempts")
    op.drop_column("seller_reports", "claimed_at")
