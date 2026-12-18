"""Integration tests run migrations and import in a unique temporary PostgreSQL schema."""

from contextlib import contextmanager
from uuid import uuid4

from alembic import command
from alembic.config import Config
from app.core.config import config
from app.core.security import hasher
from app.database.session import SessionLocal, engine
from app.models import User
from app.services.importer import import_csv
from sqlalchemy import event, text


@contextmanager
def isolated_schema(folder, admin_password):
    schema = "qa_" + uuid4().hex
    original_media = config.media
    original_origin = config.public_origin
    config.media = folder
    config.public_origin = None
    with engine.begin() as c:
        c.execute(text("CREATE SCHEMA " + schema))

    def search_path(conn, rec, proxy):
        # A rollback should not move subsequent transactions back to the public schema.
        conn.execute("SET search_path TO " + schema)
        conn.commit()

    event.listen(engine, "checkout", search_path)
    try:
        cfg = Config("alembic.ini")
        command.upgrade(cfg, "head")
        results = import_csv()
        with SessionLocal.begin() as db:
            db.add(
                User(
                    role="admin",
                    email="admin@example.org",
                    name="QA",
                    password_hash=hasher.hash(admin_password),
                )
            )
        yield results
    finally:
        event.remove(engine, "checkout", search_path)
        engine.dispose()
        with engine.begin() as c:
            c.execute(text("DROP SCHEMA " + schema + " CASCADE"))
        config.media = original_media
        config.public_origin = original_origin
