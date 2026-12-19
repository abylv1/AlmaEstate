"""PostgreSQL persistence. Import rows are immutable, listing corrections live separately."""

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, relationship
from sqlalchemy.orm import mapped_column as col


class Base(DeclarativeBase):
    pass


def stamp():
    return col(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = col(primary_key=True)
    email: Mapped[str] = col(String(254), unique=True)
    password_hash: Mapped[str]
    name: Mapped[str] = col(String(90))
    phone: Mapped[str | None]
    bio: Mapped[str | None]
    role: Mapped[str] = col(index=True)
    enabled: Mapped[bool] = col(server_default=text("true"))
    created_at: Mapped[datetime] = stamp()
    last_seen: Mapped[datetime | None] = col(DateTime(timezone=True))
    # True once every tab of the user is closed or hidden; cleared by the next heartbeat.
    away: Mapped[bool] = col(server_default=text("true"))
    __table_args__ = (CheckConstraint("role IN ('buyer','seller','admin')"),)


class Login(Base):
    __tablename__ = "sessions"
    token_id: Mapped[str] = col(primary_key=True)
    user_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = col(DateTime(timezone=True), index=True)


class Rate(Base):
    __tablename__ = "rate_limits"
    key: Mapped[str] = col(primary_key=True)
    hits: Mapped[int]
    expires: Mapped[int] = col(BigInteger, index=True)


class District(Base):
    __tablename__ = "districts"
    name: Mapped[str] = col(primary_key=True)
    osm_id: Mapped[str] = col(unique=True)


class ImportRow(Base):
    __tablename__ = "import_rows"
    source_id: Mapped[str] = col(primary_key=True)
    line: Mapped[int]
    raw: Mapped[dict] = col(JSONB)
    issues: Mapped[list] = col(JSONB)
    imported_at: Mapped[datetime] = stamp()


class Property(Base):
    __tablename__ = "properties"
    id: Mapped[int] = col(primary_key=True)
    source_id: Mapped[str | None] = col(ForeignKey("import_rows.source_id"), unique=True)
    seller_id: Mapped[int | None] = col(ForeignKey("users.id"), index=True)
    status: Mapped[str] = col(index=True)
    note: Mapped[str | None]
    title: Mapped[str]
    description: Mapped[str | None] = col(Text)
    price: Mapped[int] = col(BigInteger, index=True)
    rooms: Mapped[int] = col(index=True)
    area: Mapped[float] = col(index=True)
    year: Mapped[int | None] = col(index=True)
    floor: Mapped[int | None]
    floors: Mapped[int | None]
    district: Mapped[str | None] = col(ForeignKey("districts.name"), index=True)
    microdistrict: Mapped[str | None] = col(index=True)
    address: Mapped[str | None]
    building: Mapped[str | None]
    renovation: Mapped[str | None]
    furniture: Mapped[str | None]
    bathroom: Mapped[str | None]
    mortgage: Mapped[str | None]
    complex_code: Mapped[str | None]
    dorm: Mapped[str | None]
    lat: Mapped[float | None]
    lon: Mapped[float | None]
    created_at: Mapped[datetime] = stamp()
    updated_at: Mapped[datetime] = stamp()
    revision: Mapped[int] = col(server_default="1")
    images: Mapped[list["Photo"]] = relationship(
        order_by="Photo.position", cascade="all, delete-orphan", passive_deletes=True
    )
    seller: Mapped[User | None] = relationship()
    __table_args__ = (
        CheckConstraint("(source_id IS NULL) <> (seller_id IS NULL)"),
        CheckConstraint("status IN ('pending','published','rejected','inactive')"),
        CheckConstraint("price > 0 AND rooms > 0 AND area > 0"),
        CheckConstraint(
            "(lat IS NULL) = (lon IS NULL) AND lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180"
        ),
        Index("ix_location", "lat", "lon"),
        Index("ix_catalog", "status", "created_at", "id"),
    )


class Photo(Base):
    __tablename__ = "property_images"
    id: Mapped[int] = col(primary_key=True)
    property_id: Mapped[int] = col(ForeignKey("properties.id", ondelete="CASCADE"), index=True)
    key: Mapped[str] = col(unique=True)
    position: Mapped[int]


class MediaFile(Base):
    """Photo bytes when MEDIA_STORAGE=database (free hosting without a persistent disk)."""

    __tablename__ = "media_files"
    key: Mapped[str] = col(String(64), primary_key=True)
    small: Mapped[bool] = col(primary_key=True)
    data: Mapped[bytes] = col(LargeBinary)


def prop_fk(**kw):
    return col(ForeignKey("properties.id", ondelete="CASCADE"), **kw)


class Favorite(Base):
    __tablename__ = "favorites"
    user_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    property_id: Mapped[int] = prop_fk(primary_key=True, index=True)
    created_at: Mapped[datetime] = stamp()


class View(Base):
    __tablename__ = "property_views"
    id: Mapped[int] = col(primary_key=True)
    property_id: Mapped[int] = prop_fk(index=True)
    visitor: Mapped[str]
    bucket: Mapped[int]
    created_at: Mapped[datetime] = stamp()
    __table_args__ = (UniqueConstraint("property_id", "visitor", "bucket"),)


class Search(Base):
    __tablename__ = "search_history"
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    filters: Mapped[dict] = col(JSONB)
    created_at: Mapped[datetime] = stamp()


class Inquiry(Base):
    __tablename__ = "inquiries"
    id: Mapped[int] = col(primary_key=True)
    property_id: Mapped[int] = prop_fk(index=True)
    author_id: Mapped[int] = col(ForeignKey("users.id"), index=True)
    message: Mapped[str]
    reply: Mapped[str | None]
    status: Mapped[str] = col(server_default="new")
    created_at: Mapped[datetime] = stamp()


class Chat(Base):
    """One conversation per buyer and listing. Each side can clear its own history."""

    __tablename__ = "chats"
    id: Mapped[int] = col(primary_key=True)
    property_id: Mapped[int | None] = col(
        ForeignKey("properties.id", ondelete="SET NULL"), index=True
    )
    title: Mapped[str] = col(String(200))
    buyer_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    seller_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = stamp()
    updated_at: Mapped[datetime] = stamp()
    buyer_cleared_at: Mapped[datetime | None] = col(DateTime(timezone=True))
    seller_cleared_at: Mapped[datetime | None] = col(DateTime(timezone=True))
    buyer_read_id: Mapped[int] = col(server_default="0")
    seller_read_id: Mapped[int] = col(server_default="0")
    __table_args__ = (UniqueConstraint("property_id", "buyer_id"),)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = col(primary_key=True)
    chat_id: Mapped[int] = col(ForeignKey("chats.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = col(ForeignKey("users.id", ondelete="CASCADE"))
    text: Mapped[str | None] = col(Text)
    created_at: Mapped[datetime] = stamp()
    edited_at: Mapped[datetime | None] = col(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = col(DateTime(timezone=True))


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = col(primary_key=True)
    property_id: Mapped[int | None] = col(
        ForeignKey("properties.id", ondelete="SET NULL"), index=True
    )
    author_id: Mapped[int] = col(ForeignKey("users.id"))
    message: Mapped[str]
    status: Mapped[str] = col(server_default="open")
    created_at: Mapped[datetime] = stamp()


class Log(Base):
    __tablename__ = "admin_logs"
    id: Mapped[int] = col(primary_key=True)
    actor: Mapped[int | None] = col(ForeignKey("users.id"))
    action: Mapped[str]
    target: Mapped[str]
    created_at: Mapped[datetime] = stamp()


class SiteSettings(Base):
    __tablename__ = "site_settings"
    id: Mapped[int] = col(primary_key=True, autoincrement=False)
    support_email: Mapped[str | None]
    notice: Mapped[str | None]
    __table_args__ = (CheckConstraint("id = 1"),)


class NearbyCache(Base):
    """Points of interest within 1 km of a rounded location, as fetched from OpenStreetMap."""

    __tablename__ = "nearby_cache"
    key: Mapped[str] = col(primary_key=True)
    data: Mapped[dict] = col(JSONB)
    fetched_at: Mapped[datetime] = stamp()
