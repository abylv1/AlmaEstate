from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import selectinload

from app.core.security import Visitor, limit
from app.database.session import DB
from app.models import Property as P
from app.schemas import Filters
from app.services.catalog import cards, fetch, matching, visible
from app.services.market import (
    MIN_SAMPLE,
    archive,
    benchmark,
    district_medians,
    median_of,
    ppm,
    sane,
    source_info,
)
from app.services.nearby import nearby

router = APIRouter(tags=["Аналитика"])
EDGES = [200_000, 500_000, 700_000, 1_000_000]  # the five map colour bands


@router.get("/market/districts")
def districts(db: DB):
    """Median price per m² by district over valid archived offers, with the band distribution."""
    band = case(*[(ppm < edge, i) for i, edge in enumerate(EDGES)], else_=len(EDGES))
    stats = {
        d: {"p25": round(a), "p75": round(b)}
        for d, a, b in db.execute(
            select(
                P.district,
                func.percentile_cont(0.25).within_group(ppm),
                func.percentile_cont(0.75).within_group(ppm),
            )
            .where(archive())
            .group_by(P.district)
        )
    }
    spread = {}
    for d, b, n in db.execute(select(P.district, band, func.count()).where(archive()).group_by(P.district, band)):
        spread.setdefault(d, [0] * (len(EDGES) + 1))[b] = n
    sellers = dict(
        db.execute(
            select(P.district, func.count())
            .where(visible(), P.source_id.is_(None), P.district.is_not(None))
            .group_by(P.district)
        ).all()
    )
    rows = [
        {
            "district": d,
            "median": round(med) if n >= MIN_SAMPLE else None,
            "count": n,
            "bands": spread.get(d, []),
            "sellers": sellers.get(d, 0),
            **stats.get(d, {}),
        }
        for d, (med, n) in district_medians(db).items()
    ]
    rows.sort(key=lambda r: (r["median"] is None, -(r["median"] or 0)))
    excluded = db.scalar(
        select(func.count()).where(visible(), P.source_id.is_not(None), ~(P.district.is_not(None) & sane()))
    )
    return {
        "districts": rows,
        "excluded": excluded,
        "edges": EDGES,
        "min_sample": MIN_SAMPLE,
        "source": source_info(db),
    }


@router.get("/market/budget")
def budget(
    db: DB,
    budget: int = Query(ge=1, le=10**14),
    rooms: int | None = Query(None, ge=1, le=100),
    area_min: float | None = Query(None, ge=0, le=10**6),
    area_max: float | None = Query(None, ge=0, le=10**6),
    district: str | None = Query(None, max_length=100),
):
    """Where does the budget suffice? Counts per district, archive and sellers apart."""
    if area_min is not None and area_max is not None and area_min > area_max:
        raise HTTPException(422, "Минимум не может быть больше максимума")
    base = dict(rooms=rooms, area_min=area_min, area_max=area_max)
    within = Filters(**base, price_max=budget)
    rows = {}
    for d, seller, n in db.execute(
        select(P.district, P.source_id.is_(None), func.count())
        .where(*matching(within))
        .group_by(P.district, P.source_id.is_(None))
    ):
        r = rows.setdefault(d, {"district": d, "csv": 0, "seller": 0})
        r["seller" if seller else "csv"] += n
    out = sorted(rows.values(), key=lambda r: (r["district"] is None, -(r["csv"] + r["seller"])))
    similar = None
    if district:
        # Similar flats: same district, rooms and area — the median ignores the budget on purpose.
        group = [archive(), P.district == district, *matching(Filters(**base))[1:]]
        similar = {
            "district": district,
            "rooms": rooms,
            "area_min": area_min,
            "area_max": area_max,
            **median_of(db, *group),
            "within_budget": db.scalar(select(func.count()).where(*group, P.price <= budget)),
            "district_median": round(district_medians(db).get(district, (0, 0))[0]) or None,
            "min_sample": MIN_SAMPLE,
        }
        if similar["count"] < MIN_SAMPLE:
            similar.update(ppm=None, price=None)
    return {"districts": out, "similar": similar, "source": source_info(db)}


@router.get("/compare")
def compare(db: DB, user: Visitor, ids: str = Query(max_length=60)):
    """Up to three flats side by side. Unavailable ids are reported, not silently dropped."""
    try:
        wanted = list(dict.fromkeys(int(i) for i in ids.split(",") if i.strip()))[:3]
    except ValueError:
        raise HTTPException(422, "Неверный список объектов")
    found = {
        p.id: p
        for p in db.scalars(select(P).where(P.id.in_(wanted), visible()).options(selectinload(P.images)))
    }
    items = []
    for i in wanted:
        if i in found:
            p = found[i]
            card = cards(db, [p], user)[0]
            card["market"] = benchmark(db, p)
            try:
                card["nearby"] = nearby(db, p.lat, p.lon, cached_only=True) if p.lat is not None else None
            except HTTPException:
                card["nearby"] = None
            items.append(card)
    return {"items": items, "missing": [i for i in wanted if i not in found], "source": source_info(db)}


@router.get("/properties/{ident}/nearby", dependencies=[limit("nearby", 30, 60)])
def around(ident: int, db: DB, user: Visitor):
    p = fetch(db, ident, user)
    if p.lat is None:
        raise HTTPException(404, "У объекта нет координат")
    return nearby(db, p.lat, p.lon)
