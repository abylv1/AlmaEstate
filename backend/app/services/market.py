"""Price-per-m² benchmarks: district medians over archived offers, budget search, comparisons.

Definitions (also explained on the About page and in the "Как мы считаем?" dialog):
* price per m² of one record = price in KZT / total area in m²;
* district median = median price per m² over every *valid* archived sale offer (CSV rows)
  in that Almaty district — never limited to a page, the visible map or a budget;
* a record is valid when its district is known, 10 m² <= area <= 1 000 m² and
  50 000 <= price per m² <= 10 000 000 KZT (this drops placeholder prices such as 1 ₸);
* deviation = (record price per m² / district median − 1) × 100 %, rounded at the end;
* fewer than MIN_SAMPLE valid records → "insufficient data", no percentage.
"""

import time

from sqlalchemy import and_, func, select

from app.core.config import config
from app.models import ImportRow
from app.models import Property as P
from app.services.catalog import visible

MIN_SAMPLE = 5
AREA_RANGE = (10, 1000)
PPM_RANGE = (50_000, 10_000_000)
LEVEL = 0.05  # |deviation| below 0.05 % rounds to 0.0 → "на уровне медианы"
CACHE_SECONDS = 600

ppm = P.price / P.area


def sane():
    """A record whose price and area can be used for price-per-m² statistics."""
    return and_(
        P.area >= AREA_RANGE[0],
        P.area <= AREA_RANGE[1],
        ppm >= PPM_RANGE[0],
        ppm <= PPM_RANGE[1],
    )


def archive():
    """Valid archived offers (CSV) inside a known district: the benchmark population."""
    return and_(visible(), P.source_id.is_not(None), P.district.is_not(None), sane())


def median_table():
    return (
        select(
            P.district.label("district"),
            func.percentile_cont(0.5).within_group(ppm).label("median"),
            func.count().label("n"),
        )
        .where(archive())
        .group_by(P.district)
        .subquery()
    )


def below_median():
    """SQL condition: record price per m² below the median of its own district (n >= 5)."""
    m = median_table()
    return and_(
        P.district.is_not(None),
        sane(),
        ppm < select(m.c.median).where(m.c.district == P.district, m.c.n >= MIN_SAMPLE).scalar_subquery(),
    )


_cache: dict = {}


def forget():
    _cache.clear()


def district_medians(db):
    """{district: (median price per m², number of valid archived records)}; cached briefly."""
    hit = _cache.get("medians")
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    m = median_table()
    data = {d: (float(med), n) for d, med, n in db.execute(select(m.c.district, m.c.median, m.c.n))}
    _cache["medians"] = (time.monotonic(), data)
    return data


def source_info(db):
    hit = _cache.get("source")
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    imported = db.scalar(select(func.max(ImportRow.imported_at)))
    data = {
        "name": "Архив предложений о продаже квартир в Алматы (CSV)",
        "exported": config.data_export_date,
        "imported": imported.date().isoformat() if imported else None,
    }
    _cache["source"] = (time.monotonic(), data)
    return data


def deviation(value, median):
    return round((value / median - 1) * 100, 1)


def verdict(d):
    return "level" if abs(d) < LEVEL else "below" if d < 0 else "above"


def benchmark(db, p):
    """Compare one record with the median of its district."""
    value = p.price / p.area if p.area and p.area > 0 and p.price > 0 else None
    out = {
        "ppm": round(value) if value else None,
        "district": p.district,
        "median": None,
        "count": 0,
        "deviation": None,
        "status": "insufficient",
        "reason": None,
        "own_source": "csv" if p.source_id else "seller",
        "source": source_info(db),
        "min_sample": MIN_SAMPLE,
    }
    if not p.district:
        out["reason"] = "unknown_district"
        return out
    median, n = district_medians(db).get(p.district, (None, 0))
    out["count"] = n
    if value is None or not (
        AREA_RANGE[0] <= p.area <= AREA_RANGE[1] and PPM_RANGE[0] <= value <= PPM_RANGE[1]
    ):
        out["reason"] = "invalid_record"
        return out
    if not median or median <= 0 or n < MIN_SAMPLE:
        out["reason"] = "small_sample"
        return out
    d = deviation(value, median)
    out.update(median=round(median), deviation=d, status=verdict(d))
    return out


def median_of(db, *conditions):
    row = db.execute(
        select(func.percentile_cont(0.5).within_group(ppm), func.percentile_cont(0.5).within_group(P.price), func.count())
        .where(*conditions)
    ).one()
    return {
        "ppm": round(row[0]) if row[0] is not None else None,
        "price": round(row[1]) if row[1] is not None else None,
        "count": row[2],
    }
