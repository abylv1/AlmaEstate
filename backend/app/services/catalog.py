from fastapi import HTTPException
from sqlalchemy import String, and_, cast, func, literal, or_, select
from sqlalchemy.orm import selectinload

from app.models import Favorite, Inquiry, User, View
from app.models import Property as P
from app.services.geography import near_almaty


def contains(column, term):
    # PostgreSQL in the C locale folds ASCII only. Handle Russian and Kazakh explicitly.
    upper = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯӘҒҚҢӨҰҮҺІ"
    return func.lower(func.translate(column, upper, upper.lower())).contains(
        term.lower(), autoescape=True
    )


def visible():
    return and_(
        P.status == "published", or_(P.seller_id.is_(None), P.seller.has(User.enabled.is_(True)))
    )


def matching(f):
    conditions = [visible()]
    if f.q:
        cols = [
            P.title,
            P.district,
            P.microdistrict,
            P.address,
            P.description,
            P.complex_code,
            cast(P.id, String),
            literal("Алматы"),
        ]
        if f.q.startswith(("#", "№")) and f.q[1:].isdigit():
            conditions.append(cast(P.id, String) == f.q[1:])
        else:
            for word in f.q.split()[:12]:
                conditions.append(contains(func.concat_ws(" ", *cols), word))
    for name in (
        "district",
        "microdistrict",
        "rooms",
        "floor",
        "floors",
        "year",
        "building",
        "renovation",
        "seller_id",
    ):
        value = getattr(f, name)
        if value is not None:
            field = getattr(P, name)
            if name == "rooms" and value >= 5:
                conditions.append(field >= 5)  # "5+" in the search covers every larger flat
            else:
                conditions.append(field.is_(None) if value == "__unknown" else field == value)
    for name in ("price", "area"):
        lo, hi = getattr(f, name + "_min"), getattr(f, name + "_max")
        if lo is not None:
            conditions.append(getattr(P, name) >= lo)
        if hi is not None:
            conditions.append(getattr(P, name) <= hi)
    if f.below_median:
        from app.services.market import below_median

        conditions.append(below_median())
    if f.source:
        conditions.append(
            P.source_id.is_(None) if f.source == "seller" else P.source_id.is_not(None)
        )
    return conditions


def ordering(sort):
    return {
        "new": P.created_at.desc(),
        "low": P.price.asc(),
        "high": P.price.desc(),
        "area": P.area.desc(),
        "ppm_low": (P.price / P.area).asc(),
        "ppm_high": (P.price / P.area).desc(),
    }[sort]


def fetch(db, ident, user=None, lock=False):
    q = select(P).where(P.id == ident).options(selectinload(P.images))
    p = db.scalar(q.with_for_update() if lock else q)
    if p and user and (user.role == "admin" or p.seller_id == user.id):
        return p
    if not p or p.status != "published" or (p.seller_id and not p.seller.enabled):
        raise HTTPException(404, "Объект недоступен")
    return p


def manageable(db, ident, user):
    p = fetch(db, ident, user, True)
    if user.role != "admin" and p.seller_id != user.id:
        raise HTTPException(403, "Вы не можете менять чужое объявление")
    return p


def revision(p, expected):
    if p.revision != expected:
        raise HTTPException(409, "Объявление уже изменилось. Обновите страницу.")


def counts(db, ids, model):
    return dict(
        db.execute(
            select(model.property_id, func.count())
            .where(model.property_id.in_(ids))
            .group_by(model.property_id)
        ).all()
    )


def cards(db, items, user, stats=False):
    ids = [p.id for p in items]
    if not ids:
        return []
    fav = (
        set(
            db.scalars(
                select(Favorite.property_id).where(
                    Favorite.user_id == user.id, Favorite.property_id.in_(ids)
                )
            )
        )
        if user
        else set()
    )
    if stats:
        views, likes, messages = [counts(db, ids, m) for m in (View, Favorite, Inquiry)]
    out = []
    for p in items:
        record = {
            k: getattr(p, k)
            for k in (
                "id",
                "price",
                "title",
                "rooms",
                "area",
                "floor",
                "floors",
                "year",
                "district",
                "microdistrict",
                "address",
                "lat",
                "lon",
                "seller_id",
                "status",
                "created_at",
                "revision",
            )
        }
        record.update(
            source="csv" if p.source_id else "seller",
            favorite=p.id in fav,
            cover=f"/api/photos/{p.images[0].id}?small=true" if p.images else None,
            outside=p.lat is not None and not near_almaty(p.lat, p.lon),
            inconsistent=bool(p.floor and p.floors and p.floor > p.floors),
        )
        if stats:
            record.update(
                note=p.note,
                views=views.get(p.id, 0),
                likes=likes.get(p.id, 0),
                inquiries=messages.get(p.id, 0),
            )
        out.append(record)
    return out


def catalog_page(db, user, conditions, by, page, size, stats=False):
    split = dict(
        db.execute(
            select(P.source_id.is_(None), func.count()).where(*conditions).group_by(P.source_id.is_(None))
        ).all()
    )
    total = sum(split.values())
    items = db.scalars(
        select(P)
        .where(*conditions)
        .options(selectinload(P.images))
        .order_by(by, P.id.desc())
        .limit(size)
        .offset((page - 1) * size)
    ).all()
    return {
        "items": cards(db, items, user, stats),
        "total": total,
        "sources": {"csv": split.get(False, 0), "seller": split.get(True, 0)},
        "page": page,
        "size": size,
    }
