"""api hardening indexes

Revision ID: 0002
Revises: 0001
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = '0002'
down_revision: str | None = '0001'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    # The column change alone would still stop at the 32-bit limit of the sequence.
    op.execute("ALTER SEQUENCE messages_id_seq AS bigint")
    op.execute("ALTER SEQUENCE rate_events_id_seq AS bigint")
    op.alter_column('memberships', 'last_read_id',
               existing_type=sa.INTEGER(),
               type_=sa.BigInteger(),
               existing_nullable=False,
               existing_server_default=sa.text('0'))
    op.create_index('ix_memberships_user_id_pool_id', 'memberships', ['user_id', 'pool_id'], unique=False)
    op.alter_column('messages', 'id',
               existing_type=sa.INTEGER(),
               type_=sa.BigInteger(),
               existing_nullable=False)
    op.create_index('ix_messages_pool_id_created_at', 'messages', ['pool_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_messages_reply_to_user_id'), 'messages', ['reply_to_user_id'], unique=False)
    op.create_index(op.f('ix_messages_report_id'), 'messages', ['report_id'], unique=False)
    op.create_index(op.f('ix_messages_user_id'), 'messages', ['user_id'], unique=False)
    op.add_column('pools', sa.Column('nudge_claimed_at', sa.DateTime(timezone=True), nullable=True))
    op.drop_index(op.f('ix_pools_category'), table_name='pools')
    op.drop_index(op.f('ix_pools_city'), table_name='pools')
    op.drop_index(op.f('ix_pools_status'), table_name='pools')
    op.create_index('ix_pools_active_newest', 'pools', [sa.literal_column('created_at DESC'), sa.literal_column('id DESC')], unique=False, postgresql_where=sa.text("status <> 'closed'"))
    op.create_index('ix_pools_lower_city', 'pools', [sa.literal_column('lower(city)')], unique=False)
    op.create_index('ix_pools_title_trgm', 'pools', ['title'], unique=False, postgresql_using='gin', postgresql_ops={'title': 'gin_trgm_ops'})
    op.alter_column('rate_events', 'id',
               existing_type=sa.INTEGER(),
               type_=sa.BigInteger(),
               existing_nullable=False)
    op.create_index('ix_rate_events_created_at', 'rate_events', ['created_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_rate_events_created_at', table_name='rate_events')
    op.alter_column('rate_events', 'id',
               existing_type=sa.BigInteger(),
               type_=sa.INTEGER(),
               existing_nullable=False)
    op.drop_index('ix_pools_title_trgm', table_name='pools', postgresql_using='gin', postgresql_ops={'title': 'gin_trgm_ops'})
    op.drop_index('ix_pools_lower_city', table_name='pools')
    op.drop_index('ix_pools_active_newest', table_name='pools', postgresql_where=sa.text("status <> 'closed'"))
    op.create_index(op.f('ix_pools_status'), 'pools', ['status'], unique=False)
    op.create_index(op.f('ix_pools_city'), 'pools', ['city'], unique=False)
    op.create_index(op.f('ix_pools_category'), 'pools', ['category'], unique=False)
    op.drop_column('pools', 'nudge_claimed_at')
    op.drop_index(op.f('ix_messages_user_id'), table_name='messages')
    op.drop_index(op.f('ix_messages_report_id'), table_name='messages')
    op.drop_index(op.f('ix_messages_reply_to_user_id'), table_name='messages')
    op.drop_index('ix_messages_pool_id_created_at', table_name='messages')
    op.alter_column('messages', 'id',
               existing_type=sa.BigInteger(),
               type_=sa.INTEGER(),
               existing_nullable=False)
    op.drop_index('ix_memberships_user_id_pool_id', table_name='memberships')
    op.alter_column('memberships', 'last_read_id',
               existing_type=sa.BigInteger(),
               type_=sa.INTEGER(),
               existing_nullable=False,
               existing_server_default=sa.text('0'))
    op.execute("ALTER SEQUENCE rate_events_id_seq AS integer")
    op.execute("ALTER SEQUENCE messages_id_seq AS integer")
