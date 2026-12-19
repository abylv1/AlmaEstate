import secrets
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import String, cast, delete, func, or_, select, update

from app.api.auth import account
from app.core.security import Admin, audit, hasher, now
from app.database.session import DB
from app.models import ImportRow, Inquiry, Log, Login, Photo, Report, SiteSettings, User, View
from app.models import Property as P
from app.schemas import Account, SiteOptions, Status
from app.services import market, media
from app.services.catalog import catalog_page, contains, visible

router = APIRouter(prefix="/admin", tags=["Администрирование"])
Page = Annotated[int, Query(ge=1, le=1000000)]
TextQuery = Annotated[str, Query(max_length=120)]
SIZE = 12


def activity():
    return (
        User.enabled.is_(True),
        User.last_seen > now() - timedelta(minutes=5),
        User.id.in_(select(Login.user_id).where(Login.expires_at > now())),
    )


@router.get("/overview")
def dashboard(admin: Admin, db: DB, days: Literal["7", "30", "90"] = "30"):
    def count(model, *where):
        return db.scalar(select(func.count()).select_from(model).where(*where))

    def series(column, metric, *where):
        return [
            [label, round(value)]
            for label, value in db.execute(
                select(column, metric).where(visible(), *where).group_by(column).order_by(column)
            )
        ]

    localday = func.date(func.timezone("Asia/Almaty", func.now()))
    today = db.scalar(select(localday))
    dates = [today - timedelta(days=d) for d in reversed(range(int(days)))]

    def daily(model, *where):
        day = func.date(func.timezone("Asia/Almaty", model.created_at))
        data = dict(
            db.execute(select(day, func.count()).where(day >= dates[0], *where).group_by(day)).all()
        )
        return [[str(k), data.get(k, 0)] for k in dates]

    district = func.coalesce(P.district, "Район не указан")
    new = daily(P, P.seller_id.is_not(None))
    return {
        "users": count(User),
        "active": count(User, *activity()),
        "sellers": count(User, User.role == "seller"),
        "properties": count(P),
        "published": count(P, visible()),
        "pending": count(P, P.status == "pending"),
        "views": count(View),
        "reports": count(Report, Report.status == "open"),
        "new": sum(v for k, v in new),
        "charts": {
            "registrations": daily(User),
            "listings": new,
            "districts": series(district, func.count()),
            "prices": series(district, func.avg(P.price)),
            "rooms": series(P.rooms, func.count()),
            "unit": series(district, func.avg(P.price / P.area)),
        },
    }


def page_of(db, stmt, by, ident, page, transform):
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    data = db.execute(stmt.order_by(by, ident.desc()).offset((page - 1) * SIZE).limit(SIZE))
    return {"items": [transform(*row) for row in data], "total": total, "page": page, "size": SIZE}


@router.get("/users")
def users(
    admin: Admin,
    db: DB,
    page: Page = 1,
    q: TextQuery = "",
    role: Literal["seller", "buyer", "admin"] | None = None,
    state: Literal["online", "enabled", "disabled"] | None = None,
    sort: Literal["new", "old", "name"] = "new",
):
    stmt = select(User)
    if q:
        stmt = stmt.where(or_(contains(User.name, q), contains(User.email, q)))
    if role:
        stmt = stmt.where(User.role == role)
    if state == "online":
        stmt = stmt.where(*activity())
    elif state:
        stmt = stmt.where(User.enabled.is_(state == "enabled"))
    return page_of(
        db,
        stmt,
        {"new": User.id.desc(), "old": User.id, "name": User.name}[sort],
        User.id,
        page,
        account,
    )


@router.patch("/users/{ident}")
def toggle(ident: int, body: Account, admin: Admin, db: DB):
    u = db.get(User, ident, with_for_update=True)
    if not u:
        raise HTTPException(404, "Пользователь не найден")
    if u.role == "admin":
        raise HTTPException(403, "Нельзя заблокировать администратора")
    u.enabled = body.enabled
    if not u.enabled:
        db.execute(delete(Login).where(Login.user_id == u.id))
    audit(db, admin, "Активация" if u.enabled else "Блокировка", ident)
    db.commit()
    return account(u)


def editable(db, ident):
    u = db.get(User, ident, with_for_update=True)
    if not u:
        raise HTTPException(404, "Пользователь не найден")
    if u.role == "admin":
        raise HTTPException(403, "Действие недоступно для администратора")
    return u


# No "0/O" or "1/l/I": the admin reads the password aloud or retypes it.
ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


@router.post("/users/{ident}/password")
def reset_password(ident: int, admin: Admin, db: DB):
    """Passwords are stored only as hashes, so the admin issues a new one instead of reading it."""
    u = editable(db, ident)
    password = "".join(secrets.choice(ALPHABET) for _ in range(10))
    u.password_hash = hasher.hash(password)
    db.execute(delete(Login).where(Login.user_id == u.id))
    audit(db, admin, "Новый пароль", u.email)
    db.commit()
    return {"email": u.email, "password": password}


@router.delete("/users/{ident}")
def remove_user(ident: int, admin: Admin, db: DB):
    u = editable(db, ident)
    owned = select(P.id).where(P.seller_id == u.id)
    keys = list(db.scalars(select(Photo.key).where(Photo.property_id.in_(owned))))
    db.execute(delete(Inquiry).where(or_(Inquiry.author_id == u.id, Inquiry.property_id.in_(owned))))
    db.execute(delete(Report).where(Report.author_id == u.id))
    db.execute(delete(P).where(P.seller_id == u.id))
    db.execute(update(Log).where(Log.actor == u.id).values(actor=None))
    email = u.email
    db.delete(u)
    audit(db, admin, "Удаление пользователя", email)
    db.commit()
    media.remove(keys)
    market.forget()
    return {"ok": True}


@router.get("/properties")
def listings(
    admin: Admin,
    db: DB,
    page: Page = 1,
    q: TextQuery = "",
    status: Status | None = None,
    source: Literal["seller", "csv", "flagged"] | None = None,
    sort: Literal["new", "old", "low", "high"] = "new",
):
    clauses = []
    if status:
        clauses.append(P.status == status)
    if q:
        clauses.append(
            or_(
                contains(func.concat_ws(" ", P.title, P.address, P.district, P.microdistrict), q),
                cast(P.id, String) == q.lstrip("#"),
            )
        )
    if source == "flagged":
        clauses.append(P.source_id.in_(select(ImportRow.source_id).where(ImportRow.issues != [])))
    elif source:
        clauses.append(P.source_id.is_(None) if source == "seller" else P.source_id.is_not(None))
    by = {"new": P.updated_at.desc(), "old": P.id, "low": P.price, "high": P.price.desc()}[sort]
    return catalog_page(db, admin, clauses, by, page, SIZE, True)


@router.get("/reports")
def reports(
    admin: Admin,
    db: DB,
    page: Page = 1,
    q: TextQuery = "",
    status: Literal["open", "resolved"] | None = None,
    sort: Literal["new", "old"] = "new",
):
    stmt = select(Report, User.email).join(User)
    if status:
        stmt = stmt.where(Report.status == status)
    if q:
        stmt = stmt.where(
            contains(func.concat_ws(" ", Report.message, Report.property_id, User.email), q)
        )
    return page_of(
        db,
        stmt,
        Report.id.desc() if sort == "new" else Report.id,
        Report.id,
        page,
        lambda r, email: {
            "id": r.id,
            "status": r.status,
            "message": r.message,
            "author": email,
            "property_id": r.property_id,
            "created_at": r.created_at,
        },
    )


@router.patch("/reports/{ident}")
def resolve(ident: int, status: Literal["resolved", "open"], admin: Admin, db: DB):
    r = db.get(Report, ident)
    if not r:
        raise HTTPException(404, "Жалоба не найдена")
    r.status = status
    audit(db, admin, "Жалоба · " + status, r.id)
    db.commit()
    return {"status": r.status}


@router.get("/logs")
def logs(
    admin: Admin,
    db: DB,
    page: Page = 1,
    q: TextQuery = "",
    sort: Literal["new", "old"] = "new",
    role: Literal["buyer", "seller", "admin"] | None = None,
):
    stmt = select(Log, User.name, User.role).join(User)
    if role:
        stmt = stmt.where(User.role == role)
    if q:
        stmt = stmt.where(contains(func.concat_ws(" ", Log.target, Log.action, User.name), q))
    return page_of(
        db,
        stmt,
        Log.id.desc() if sort == "new" else Log.id,
        Log.id,
        page,
        lambda r, name, role: {
            "id": r.id,
            "name": name,
            "role": role,
            "actor": r.actor,
            "action": r.action,
            "target": r.target,
            "created_at": r.created_at,
        },
    )


@router.put("/settings")
def settings(body: SiteOptions, db: DB, admin: Admin):
    row = db.merge(SiteSettings(id=1, **body.model_dump()))
    audit(db, admin, "Настройки сайта", "AlmaEstate")
    db.commit()
    return {"notice": row.notice, "support_email": row.support_email}
