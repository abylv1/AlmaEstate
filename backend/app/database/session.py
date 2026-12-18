from typing import Annotated

from fastapi import Depends
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import config

url = config.db_url()
# Neon's pooled address ("-pooler") runs PgBouncer: no server-side prepared statements there.
pooled = "-pooler" in str(url)
engine = create_engine(
    url,
    pool_pre_ping=True,
    pool_size=8,
    max_overflow=12,
    pool_recycle=240,
    connect_args={"prepare_threshold": None} if pooled else {},
)


@event.listens_for(engine, "connect")
def session_defaults(dbapi_connection, record):
    # Plain SET instead of the "options" startup parameter, which hosted
    # PostgreSQL proxies (Neon, Supabase poolers) reject.
    with dbapi_connection.cursor() as cur:
        cur.execute("SET timezone TO 'UTC'")
        cur.execute("SET lock_timeout TO 5000")
    dbapi_connection.commit()


SessionLocal = sessionmaker(engine, expire_on_commit=False)


def session():
    with SessionLocal() as db:
        yield db


DB = Annotated[Session, Depends(session)]
