from alembic import context
from sqlalchemy import create_engine, pool

import app.models  # noqa: F401  Registers every table on Base.metadata.
from app.config import settings
from app.db import Base


def run_migrations() -> None:
    # Its own engine, because the app's timeouts would cancel long index builds.
    engine = create_engine(settings.database_url, poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


run_migrations()
