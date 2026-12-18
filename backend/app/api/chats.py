"""Buyer ↔ seller chats. Admins can list and delete chats but never read them."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import delete, func, or_, select, update

from app.core.security import Admin, Member, audit, limit, now
from app.database.session import DB
from app.models import Chat, ChatMessage, Photo, User
from app.models import Property as P
from app.services.catalog import fetch

router = APIRouter(tags=["Чаты"])
Msg = ChatMessage


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid")
    property_id: int


class Presence(BaseModel):
    model_config = ConfigDict(extra="forbid")
    online: bool


ONLINE_WINDOW = timedelta(seconds=50)
EDIT_WINDOW = timedelta(minutes=15)
DELETE_WINDOW = timedelta(hours=48)


def online(u: User | None) -> bool:
    return bool(u and not u.away and u.last_seen and u.last_seen > now() - ONLINE_WINDOW)


class Text(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


def side(chat: Chat, user) -> str:
    if chat.buyer_id == user.id:
        return "buyer"
    if chat.seller_id == user.id:
        return "seller"
    raise HTTPException(404, "Чат не найден")


def own(db, ident: int, user, lock=False) -> tuple[Chat, str]:
    q = select(Chat).where(Chat.id == ident)
    chat = db.scalar(q.with_for_update() if lock else q)
    if not chat:
        raise HTTPException(404, "Чат не найден")
    return chat, side(chat, user)


def visible_since(chat: Chat, me: str):
    """Messages this side can still see after clearing its history."""
    cleared = getattr(chat, me + "_cleared_at")
    return Msg.created_at > cleared if cleared else True


def show(m: Msg, user) -> dict:
    return {
        "id": m.id,
        "mine": m.sender_id == user.id,
        "text": None if m.deleted_at else m.text,
        "deleted": m.deleted_at is not None,
        "edited": m.edited_at is not None and m.deleted_at is None,
        "created_at": m.created_at,
    }


def overview(db, chat: Chat, user) -> dict:
    me = side(chat, user)
    other = chat.seller_id if me == "buyer" else chat.buyer_id
    peer = db.get(User, other)
    since = visible_since(chat, me)
    last = db.scalar(
        select(Msg).where(Msg.chat_id == chat.id, since).order_by(Msg.id.desc()).limit(1)
    )
    read = getattr(chat, me + "_read_id")
    unread = db.scalar(
        select(func.count()).where(
            Msg.chat_id == chat.id, since, Msg.id > read, Msg.sender_id != user.id
        )
    )
    cover = None
    if chat.property_id:
        key = db.scalar(
            select(Photo.id)
            .where(Photo.property_id == chat.property_id)
            .order_by(Photo.position)
            .limit(1)
        )
        cover = f"/api/photos/{key}?small=true" if key else None
    return {
        "id": chat.id,
        "property_id": chat.property_id,
        "title": chat.title,
        "cover": cover,
        "role": me,
        "peer": peer.name if peer else None,
        "last": show(last, user) if last else None,
        "unread": unread or 0,
        "updated_at": chat.updated_at,
    }


@router.post("/presence")
def presence(body: Presence, db: DB, user: Member):
    """Heartbeat from a visible tab (online) or a closing/hidden tab (offline)."""
    db.execute(update(User).where(User.id == user.id).values(last_seen=now(), away=not body.online))
    db.commit()
    return {"ok": True}


@router.post("/chats", status_code=201)
def start(body: Start, db: DB, user: Member):
    if user.role == "admin":
        raise HTTPException(403, "Администратор не участвует в переписке")
    p = fetch(db, body.property_id)
    if not p.seller_id or p.seller_id == user.id:
        raise HTTPException(409, "Нет доступного получателя")
    chat = db.scalar(select(Chat).where(Chat.property_id == p.id, Chat.buyer_id == user.id))
    if not chat:
        chat = Chat(property_id=p.id, title=p.title[:200], buyer_id=user.id, seller_id=p.seller_id)
        db.add(chat)
        db.commit()
    return {"id": chat.id}


@router.get("/chats")
def chats(db: DB, user: Member):
    rows = db.scalars(
        select(Chat)
        .where(or_(Chat.buyer_id == user.id, Chat.seller_id == user.id))
        .order_by(Chat.updated_at.desc())
    ).all()
    return [overview(db, c, user) for c in rows]


@router.get("/chats/unread")
def unread(db: DB, user: Member):
    total = 0
    for me, read, cleared in (
        ("buyer", Chat.buyer_read_id, Chat.buyer_cleared_at),
        ("seller", Chat.seller_read_id, Chat.seller_cleared_at),
    ):
        total += db.scalar(
            select(func.count())
            .select_from(Msg)
            .join(Chat, Chat.id == Msg.chat_id)
            .where(
                getattr(Chat, me + "_id") == user.id,
                Msg.sender_id != user.id,
                Msg.id > read,
                or_(cleared.is_(None), Msg.created_at > cleared),
            )
        )
    return {"unread": total}


@router.get("/chats/{ident}")
def messages(ident: int, db: DB, user: Member, after: int = Query(0, ge=0)):
    chat, me = own(db, ident, user)
    rows = db.scalars(
        select(Msg)
        .where(Msg.chat_id == chat.id, visible_since(chat, me))
        .order_by(Msg.id)
    ).all()
    newest = rows[-1].id if rows else 0
    if newest > getattr(chat, me + "_read_id"):
        db.execute(update(Chat).where(Chat.id == chat.id).values({me + "_read_id": newest}))
        db.commit()
    other = chat.buyer_id if me == "seller" else chat.seller_id
    peer_read = getattr(chat, ("seller" if me == "buyer" else "buyer") + "_read_id")
    peer = db.get(User, other)
    return {
        "chat": overview(db, chat, user),
        "peer_id": other,
        "peer_seen": peer.last_seen if peer else None,
        "peer_online": online(peer),
        "now": now(),
        "peer_read_id": peer_read,
        "messages": [show(m, user) for m in rows],
    }


@router.post("/chats/{ident}/messages", status_code=201, dependencies=[limit("chat", 60, 60)])
def send(ident: int, body: Text, db: DB, user: Member):
    chat, me = own(db, ident, user, lock=True)
    m = Msg(chat_id=chat.id, sender_id=user.id, text=body.text)
    db.add(m)
    db.flush()
    chat.updated_at = now()
    setattr(chat, me + "_read_id", m.id)
    db.commit()
    return show(m, user)


@router.delete("/chats/{ident}/messages/{message}")
def remove(ident: int, message: int, db: DB, user: Member):
    """Delete for everyone: the text is erased and both sides see «Сообщение удалено»."""
    chat, _ = own(db, ident, user)
    m = db.scalar(select(Msg).where(Msg.id == message, Msg.chat_id == chat.id))
    if not m or m.sender_id != user.id:
        raise HTTPException(404, "Сообщение не найдено")
    if not m.deleted_at and m.created_at < now() - DELETE_WINDOW:
        raise HTTPException(409, "Удалить у всех можно в течение 48 часов после отправки")
    if not m.deleted_at:
        m.deleted_at = now()
        m.text = None
        db.commit()
    return {"ok": True}


@router.patch("/chats/{ident}/messages/{message}")
def edit(ident: int, message: int, body: Text, db: DB, user: Member):
    chat, _ = own(db, ident, user)
    m = db.scalar(select(Msg).where(Msg.id == message, Msg.chat_id == chat.id))
    if not m or m.sender_id != user.id or m.deleted_at:
        raise HTTPException(404, "Сообщение не найдено")
    if m.created_at < now() - EDIT_WINDOW:
        raise HTTPException(409, "Изменить сообщение можно в течение 15 минут после отправки")
    if m.text != body.text:
        m.text = body.text
        m.edited_at = now()
        db.commit()
    return show(m, user)


@router.post("/chats/{ident}/clear")
def clear(ident: int, db: DB, user: Member):
    """Clear history for this side. Once both sides cleared, the old messages are erased,
    and the chat itself is removed when nothing is left."""
    chat, me = own(db, ident, user, lock=True)
    setattr(chat, me + "_cleared_at", now())
    db.flush()
    if chat.buyer_cleared_at and chat.seller_cleared_at:
        cutoff = min(chat.buyer_cleared_at, chat.seller_cleared_at)
        db.execute(delete(Msg).where(Msg.chat_id == chat.id, Msg.created_at <= cutoff))
        left = db.scalar(select(func.count()).where(Msg.chat_id == chat.id))
        if not left:
            db.delete(chat)
            db.commit()
            return {"removed": True}
    db.commit()
    return {"removed": False}


@router.get("/admin/chats")
def admin_list(
    db: DB,
    _: Admin,
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1, le=100000),
):
    """Metadata only. Message text is never returned to administrators."""
    buyer, seller = User.__table__.alias("b"), User.__table__.alias("s")
    count = (
        select(func.count())
        .where(Msg.chat_id == Chat.id)
        .correlate(Chat)
        .scalar_subquery()
    )
    stmt = (
        select(Chat, buyer.c.name, buyer.c.email, seller.c.name, seller.c.email, count, P.status)
        .join(buyer, buyer.c.id == Chat.buyer_id)
        .join(seller, seller.c.id == Chat.seller_id)
        .outerjoin(P, P.id == Chat.property_id)
    )
    if q.strip():
        like = "%" + q.strip() + "%"
        found = [
            Chat.title.ilike(like),
            buyer.c.name.ilike(like),
            buyer.c.email.ilike(like),
            seller.c.name.ilike(like),
            seller.c.email.ilike(like),
        ]
        if q.strip().isdigit():
            found.append(Chat.property_id == int(q.strip()))
        stmt = stmt.where(or_(*found))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(stmt.order_by(Chat.updated_at.desc()).offset((page - 1) * 20).limit(20)).all()
    return {
        "items": [
            {
                "id": c.id,
                "property_id": c.property_id,
                "title": c.title,
                "status": status,
                "buyer": bn,
                "buyer_email": be,
                "seller": sn,
                "seller_email": se,
                "messages": n,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            }
            for c, bn, be, sn, se, n, status in rows
        ],
        "total": total,
        "page": page,
        "size": 20,
    }


@router.delete("/admin/chats/{ident}")
def admin_delete(ident: int, db: DB, admin: Admin):
    chat = db.get(Chat, ident)
    if not chat:
        raise HTTPException(404, "Чат не найден")
    db.delete(chat)
    audit(db, admin, "Удаление чата", ident)
    db.commit()
    return {"ok": True}
