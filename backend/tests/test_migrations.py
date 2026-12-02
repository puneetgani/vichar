from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from app.db import engine

CONFIG = Config(Path(__file__).parents[1] / "alembic.ini")
CONFIG.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))


def reset_schema() -> None:
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))


def test_migrations_build_the_schema_the_code_expects():
    reset_schema()
    try:
        command.upgrade(CONFIG, "head")
        command.check(CONFIG)  # Raises if a model has changed without a migration.

        command.downgrade(CONFIG, "0001")
        command.upgrade(CONFIG, "head")
        command.check(CONFIG)
        assert "ix_memberships_user_id_pool_id" in {
            index["name"] for index in inspect(engine).get_indexes("memberships")
        }
    finally:
        reset_schema()
