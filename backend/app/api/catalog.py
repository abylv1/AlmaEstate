import time
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request
from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.api.auth import public_account
from app.core.security import Member, Visitor, audit, fingerprint, limit
from app.database.session import DB
from app.models import (
    District,
    Favorite,
    ImportRow,
    Inquiry,
    Report,
    Search,
    SiteSettings,
    User,
    View,
)
from app.models import Property as P
from app.schemas import Filters, Message
from app.services.catalog import cards, catalog_page, fetch, matching, ordering, visible
from app.services.geography import address
from app.services.market import benchmark

router = APIRouter(tags=["Каталог"])
QueryFilters = Annotated[Filters, Query()]


@router.get("/properties")
def properties(f: QueryFilters, db: DB, user: Visitor):
    return catalog_page(db, user, matching(f), ordering(f.sort), f.page, f.size)


@router.get("/markers")
def markers(f: QueryFilters, db: DB):
    """Each row contains [id, latitude, longitude, price (KZT), rooms, area, 1 if from a seller]."""
    rows = db.execute(
        select(P.id, P.lat, P.lon, P.price, P.rooms, P.area, case((P.source_id.is_(None), 1), else_=0))
        .where(*matching(f), P.lat.is_not(None))
        .order_by(P.id)
    ).all()
    return [list(row) for row in rows]


@router.get("/options")
def options(db: DB):
    def values(column):
        return db.scalars(
            select(column).where(visible(), column.is_not(None)).distinct().order_by(column)
        ).all()

    settings = db.get(SiteSettings, 1)
    return {
        "notice": settings.notice if settings else None,
        "support_email": settings.support_email if settings else None,
        "available_rooms": values(P.rooms),
        "districts": db.scalars(select(District.name).order_by(District.name)).all(),
        "microdistricts": [
            list(row)
            for row in db.execute(
                select(P.district, P.microdistrict)
                .where(visible(), P.microdistrict.is_not(None))
                .distinct()
                .order_by(P.microdistrict)
            )
        ],
        # Archive codes ("Код 2") have no confirmed dictionary, so they are not offered as filters.
        "buildings": [v for v in values(P.building) if not v.startswith("Код ")],
        "renovations": [v for v in values(P.renovation) if not v.startswith("Код ")],
    }


@router.get("/locate")
def locate(lat: float, lon: float):
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise HTTPException(422, "Проверьте координаты")
    d, m = address(lat, lon)
    return {"district": d, "microdistrict": m}


@router.get("/properties/{ident}")
def detail(ident: int, db: DB, user: Visitor):
    p = fetch(db, ident, user)
    manage = bool(user and (user.role == "admin" or user.id == p.seller_id))
    result = cards(db, [p], user, manage)[0]
    result.update(
        {
            k: getattr(p, k)
            for k in (
                "description",
                "building",
                "renovation",
                "furniture",
                "bathroom",
                "mortgage",
                "dorm",
                "complex_code",
            )
        }
    )
    result["images"] = [{"id": i.id, "url": f"/api/photos/{i.id}"} for i in p.images]
    result["seller"] = public_account(p.seller) if p.seller else None
    if p.source_id:
        row = db.get(ImportRow, p.source_id)
        result.update(line=row.line, issues=row.issues)
        if manage:
            result["original"] = row.raw
    similar = db.scalars(
        select(P)
        .where(visible(), P.id != ident, P.rooms == p.rooms)
        .order_by(case((P.district == p.district, 0), else_=1), func.abs(P.price - p.price), P.id)
        .limit(3)
    ).all()
    result["similar"] = cards(db, similar, user)
    result["market"] = benchmark(db, p)
    return result


@router.post("/properties/{ident}/view", dependencies=[limit("view", 200, 60)])
def record_view(ident: int, db: DB, user: Visitor, request: Request):
    p = fetch(db, ident, user)
    if p.status == "published" and not (user and (user.role == "admin" or user.id == p.seller_id)):
        bucket = int(time.time() // 1800)
        key = (
            str(user.id)
            if user
            else f"{request.client.host}:{request.headers.get('user-agent', '')}"
        )
        db.execute(
            insert(View)
            .values(property_id=ident, bucket=bucket, visitor=fingerprint(f"{bucket}:{key}"))
            .on_conflict_do_nothing()
        )
        db.commit()
    return {"ok": True}


@router.get("/sellers/{ident}")
def seller(ident: int, db: DB):
    u = db.get(User, ident)
    if not u or not u.enabled or u.role != "seller":
        raise HTTPException(404, "Продавец не найден")
    return public_account(u)


@router.get("/favorites")
def favorites(db: DB, user: Member, page: int = Query(1, ge=1, le=1000000)):
    return catalog_page(
        db,
        user,
        [visible(), P.id.in_(select(Favorite.property_id).where(Favorite.user_id == user.id))],
        P.created_at.desc(),
        page,
        12,
    )


@router.put("/favorites/{ident}")
def save(ident: int, db: DB, user: Member):
    fetch(db, ident)
    db.execute(insert(Favorite).values(property_id=ident, user_id=user.id).on_conflict_do_nothing())
    db.commit()
    return {"favorite": True}


@router.delete("/favorites/{ident}")
def unsave(ident: int, db: DB, user: Member):
    db.execute(delete(Favorite).where(Favorite.user_id == user.id, Favorite.property_id == ident))
    db.commit()
    return {"favorite": False}


@router.get("/history")
def history(db: DB, user: Member):
    return db.scalars(
        select(Search).where(Search.user_id == user.id).order_by(Search.id.desc()).limit(50)
    ).all()


@router.post("/history", dependencies=[limit("search", 90, 60)])
def remember(f: Filters, db: DB, user: Member):
    data = f.model_dump(exclude_none=True, exclude_defaults=True, exclude={"page", "size"})
    recent = db.scalar(
        select(Search).where(Search.user_id == user.id).order_by(Search.id.desc()).limit(1)
    )
    if data and (not recent or recent.filters != data):
        db.add(Search(user_id=user.id, filters=data))
        db.flush()
        db.execute(
            delete(Search).where(
                Search.user_id == user.id,
                Search.id.in_(
                    select(Search.id)
                    .where(Search.user_id == user.id)
                    .order_by(Search.id.desc())
                    .offset(50)
                ),
            )
        )
        db.commit()
    return {"ok": True}


@router.delete("/history")
def clear_history(db: DB, user: Member):
    db.execute(delete(Search).where(Search.user_id == user.id))
    db.commit()
    return {"ok": True}


@router.post(
    "/properties/{ident}/inquiries", status_code=201, dependencies=[limit("message", 20, 600)]
)
def contact(ident: int, body: Message, db: DB, user: Member):
    p = fetch(db, ident)
    if not p.seller_id or p.seller_id == user.id:
        raise HTTPException(409, "Нет доступного получателя")
    item = Inquiry(author_id=user.id, property_id=ident, message=body.message)
    db.add(item)
    audit(db, user, "Обращение", ident)
    db.commit()
    return {"id": item.id}


@router.get("/inquiries")
def inbox(db: DB, user: Member):
    rows = db.execute(
        select(Inquiry, P.title, P.seller_id, User.name)
        .join(P, Inquiry.property_id == P.id)
        .join(User, Inquiry.author_id == User.id)
        .where(or_(P.seller_id == user.id, Inquiry.author_id == user.id))
        .order_by(Inquiry.id.desc())
    )
    return [
        {
            "id": i.id,
            "title": t,
            "property_id": i.property_id,
            "author": name,
            "incoming": sid == user.id,
            "status": i.status,
            "message": i.message,
            "reply": i.reply,
            "created_at": i.created_at,
        }
        for i, t, sid, name in rows
    ]


@router.post(
    "/properties/{ident}/reports", status_code=201, dependencies=[limit("report", 10, 600)]
)
def report(ident: int, body: Message, db: DB, user: Member):
    fetch(db, ident)
    db.add(Report(author_id=user.id, property_id=ident, message=body.message))
    audit(db, user, "Новая жалоба", ident)
    db.commit()
    return {"ok": True}
