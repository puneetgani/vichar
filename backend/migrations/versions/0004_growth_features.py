"""growth features

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0004'
down_revision: str | None = '0003'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # New enum values can't be added inside a transaction that also uses them.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE pool_category ADD VALUE IF NOT EXISTS 'two_wheeler' BEFORE 'materials'")
        op.execute("ALTER TYPE pool_category ADD VALUE IF NOT EXISTS 'solar' BEFORE 'materials'")
        op.execute("ALTER TYPE pool_category ADD VALUE IF NOT EXISTS 'farm' BEFORE 'other'")
        op.execute("ALTER TYPE message_kind ADD VALUE IF NOT EXISTS 'offer'")
    op.create_table('seller_profiles',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('business_name', sa.String(length=120), nullable=False),
    sa.Column('city', sa.String(length=80), nullable=False),
    sa.Column('categories', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('gst_number', sa.String(length=20), nullable=True),
    sa.Column('status', sa.Enum('pending', 'verified', 'rejected', name='seller_status'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id')
    )
    op.create_table('pool_outcomes',
    sa.Column('pool_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('bought', sa.Boolean(), nullable=False),
    sa.Column('final_price_rupees', sa.BigInteger(), nullable=True),
    sa.Column('saved_rupees', sa.BigInteger(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['pool_id'], ['pools.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('pool_id', 'user_id')
    )
    op.create_index(op.f('ix_pool_outcomes_user_id'), 'pool_outcomes', ['user_id'], unique=False)
    op.create_table('seller_offers',
    sa.Column('pool_id', sa.Integer(), nullable=False),
    sa.Column('seller_id', sa.Integer(), nullable=False),
    sa.Column('amount_rupees', sa.BigInteger(), nullable=False),
    sa.Column('terms', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['pool_id'], ['pools.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['seller_id'], ['seller_profiles.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('pool_id', 'seller_id')
    )
    op.create_index(op.f('ix_seller_offers_seller_id'), 'seller_offers', ['seller_id'], unique=False)
    op.create_table('shared_quotes',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('pool_id', sa.Integer(), nullable=True),
    sa.Column('category', postgresql.ENUM(name='pool_category', create_type=False), nullable=False),
    sa.Column('item', sa.String(length=120), nullable=False),
    sa.Column('city', sa.String(length=80), nullable=False),
    sa.Column('seller_name', sa.String(length=120), nullable=True),
    sa.Column('amount_rupees', sa.BigInteger(), nullable=False),
    sa.Column('kind', sa.Enum('quote', 'final', name='quote_kind'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint('amount_rupees > 0', name='shared_quote_amount_positive'),
    sa.ForeignKeyConstraint(['pool_id'], ['pools.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_shared_quotes_category_lower_city', 'shared_quotes', ['category', sa.literal_column('lower(city)')], unique=False)
    op.create_index(op.f('ix_shared_quotes_pool_id'), 'shared_quotes', ['pool_id'], unique=False)
    op.create_index(op.f('ix_shared_quotes_user_id'), 'shared_quotes', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_shared_quotes_user_id'), table_name='shared_quotes')
    op.drop_index(op.f('ix_shared_quotes_pool_id'), table_name='shared_quotes')
    op.drop_index('ix_shared_quotes_category_lower_city', table_name='shared_quotes')
    op.drop_table('shared_quotes')
    op.drop_index(op.f('ix_seller_offers_seller_id'), table_name='seller_offers')
    op.drop_table('seller_offers')
    op.drop_index(op.f('ix_pool_outcomes_user_id'), table_name='pool_outcomes')
    op.drop_table('pool_outcomes')
    op.drop_table('seller_profiles')
    # Postgres can't remove enum values, so the added ones stay. Older code ignores them.
    op.execute("DROP TYPE IF EXISTS quote_kind")
    op.execute("DROP TYPE IF EXISTS seller_status")
