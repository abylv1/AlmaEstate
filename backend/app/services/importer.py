import csv
import json
from collections import Counter
from decimal import Decimal, InvalidOperation
from hashlib import sha256

from sqlalchemy import insert, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.config import config
from app.database.session import SessionLocal
from app.models import District, ImportRow, Property
from app.services.geography import address, boundaries, near_almaty

COLUMNS = {
    "price",
    "live_rooms",
    "live_square",
    "map_city",
    "map_lat",
    "map_lon",
    "year",
    "house_complex_name",
    "flat_floor",
    "house_floor_num",
    "flat_building",
    "flat_renovation",
    "live_furniture",
    "flat_toilet",
    "mortgage",
    "flat_priv_dorm",
}


def number(value, low, high, integer=True):
    try:
        v = Decimal(value.strip())
        if not v.is_finite() or v < low or v > high or (integer and v != int(v)):
            return None
        return int(v) if integer else float(v)
    except (InvalidOperation, TypeError, AttributeError):
        return None


def code(value):
    v = number(value, 0, 10**10)
    return f"Код {v}" if v is not None else None


def parse(row, source_id, issues):
    price = number(row["price"], 1, 10**13)
    rooms = number(row["live_rooms"], 1, 100)
    area = number(row["live_square"], 0.01, 100000, False)
    if None in (price, rooms, area) or row["map_city"].strip().casefold() not in (
        "алматы",
        "almaty",
    ):
        issues.append("invalid_required_fields")
        return None
    lat = number(row["map_lat"], -90, 90, False)
    lon = number(row["map_lon"], -180, 180, False)
    if lat is None or lon is None:
        lat = lon = None
        issues.append("invalid_coordinates")
    elif not near_almaty(lat, lon):
        issues.append("outside_area")
    district, micro = address(lat, lon)
    year = number(row["year"], 1800, 2200)
    floor = number(row["flat_floor"], 1, 300)
    floors = number(row["house_floor_num"], 1, 300)
    if floor and floors and floor > floors:
        issues.append("floor_exceeds_total")
    return {
        "source_id": source_id,
        "status": "published",
        "price": price,
        "rooms": rooms,
        "area": area,
        "year": year,
        "title": f"{rooms}-комнатная квартира, {area:g} м²",
        "lat": lat,
        "lon": lon,
        "district": district,
        "microdistrict": micro,
        "floor": floor,
        "floors": floors,
        "building": code(row["flat_building"]),
        "renovation": code(row["flat_renovation"]),
        "furniture": code(row["live_furniture"]),
        "bathroom": code(row["flat_toilet"]),
        "mortgage": code(row["mortgage"]),
        "complex_code": code(row["house_complex_name"]),
        "dorm": code(row["flat_priv_dorm"]),
    }


def import_csv(path=None):
    """Preserve identical rows using an occurrence number. Never overwrite edits or restore deletions."""
    path = path or config.data / "cleaned_almaty_only.csv"
    summary = Counter()
    with path.open(encoding="utf-8-sig", newline="") as f, SessionLocal.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(28947206)"))
        for d in boundaries("districts")[1]:
            db.execute(
                pg_insert(District)
                .values(name=d["nameRu"], osm_id=d["osm-relation-id"])
                .on_conflict_do_nothing()
            )
        rows = csv.DictReader(f)
        if not rows.fieldnames or set(rows.fieldnames) != COLUMNS:
            raise ValueError("CSV columns do not match the Almaty schema")
        known = set(db.scalars(select(ImportRow.source_id)))
        seen = Counter()
        raw, listings = [], []
        for i, row in enumerate(rows, 1):
            summary["rows"] += 1
            if None in row or None in row.values():
                raise ValueError(f"Malformed CSV row {i}")
            digest = sha256(
                json.dumps(row, sort_keys=True, ensure_ascii=False).encode()
            ).hexdigest()
            seen[digest] += 1
            source_id = f"almaty:{digest}:{seen[digest]}"
            if source_id in known:
                summary["skipped"] += 1
                continue
            issues = ["repeated_row"] if seen[digest] > 1 else []
            item = parse(row, source_id, issues)
            raw.append({"source_id": source_id, "line": i, "raw": row, "issues": issues})
            summary.update(issues)
            if item:
                listings.append(item)
                summary["created"] += 1
                summary["district_matched"] += bool(item["district"])
                summary["microdistrict_matched"] += bool(item["microdistrict"])
            else:
                summary["quarantined"] += 1
        for model, batch in ((ImportRow, raw), (Property, listings)):
            for part in range(0, len(batch), 500):
                db.execute(insert(model.__table__), batch[part : part + 500])
    from app.services.market import forget

    forget()
    return dict(summary)


if __name__ == "__main__":
    print(import_csv())
