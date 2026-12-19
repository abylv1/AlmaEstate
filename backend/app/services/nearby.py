"""Schools, kindergartens, shops, parks, malls, theatres and museums within 1 km of a flat.

Source: OpenStreetMap through the Overpass API (data © OpenStreetMap contributors, ODbL).
Asked only when someone opens a flat or a comparison, never for the whole catalogue, and
cached per location (coordinates rounded to ~10 m) for 30 days.
"""

import json
import math
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import insert

from app.core.config import config
from app.models import NearbyCache

RADIUS = 1000
FRESH = timedelta(days=30)
KINDS = {
    "school": '["amenity"="school"]',
    "kindergarten": '["amenity"="kindergarten"]',
    "shop": '["shop"~"^(supermarket|convenience|grocery)$"]',
    "park": '["leisure"="park"]',
    "mall": '["shop"="mall"]',
    "theatre": '["amenity"="theatre"]',
    "museum": '["tourism"="museum"]',
}


def distance(lat1, lon1, lat2, lon2):
    """Straight-line distance in metres (haversine)."""
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def overpass(lat, lon):
    parts = "".join(f"nwr{tag}(around:{RADIUS},{lat},{lon});" for tag in KINDS.values())
    body = urllib.parse.urlencode({"data": f"[out:json][timeout:6];({parts});out center tags;"}).encode()
    error = None
    # Each server gets a few seconds, so the whole answer stays within the proxy time limit.
    for url in [u.strip() for u in config.overpass_url.split(",") if u.strip()][:3]:
        req = urllib.request.Request(
            url, data=body, headers={"User-Agent": "AlmaEstate/1.0 (price comparison)"}
        )
        try:
            with urllib.request.urlopen(req, timeout=7) as res:
                return json.load(res)["elements"]
        except Exception as e:  # busy server, timeout or an HTML error page
            error = e
    raise error or RuntimeError("No Overpass server configured")


def kind_of(tags):
    if tags.get("amenity") in ("school", "kindergarten", "theatre"):
        return tags["amenity"]
    if tags.get("shop") == "mall":
        return "mall"
    if tags.get("shop") in ("supermarket", "convenience", "grocery"):
        return "shop"
    if tags.get("leisure") == "park":
        return "park"
    if tags.get("tourism") == "museum":
        return "museum"
    return None


LATIN = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")
KAZAKH = set("әғқңөұүһіӘҒҚҢӨҰҮҺІ")


def names(tags):
    """The place name in each site language, or None: names are never shown in another language."""
    base = (tags.get("name") or "").strip()
    letters = {c for c in base if c.isalpha()}
    latin = bool(letters) and letters <= LATIN
    return {
        "ru": tags.get("name:ru") or (base if base and not (letters & KAZAKH) else None),
        "kk": tags.get("name:kk") or (base if letters & KAZAKH or latin else None),
        "en": tags.get("name:en") or (base if latin else None),
    }


def summarise(lat, lon, elements):
    groups = {k: [] for k in KINDS}
    seen = set()
    for e in elements:
        tags = e.get("tags") or {}
        kind = kind_of(tags)
        y = e.get("lat", (e.get("center") or {}).get("lat"))
        x = e.get("lon", (e.get("center") or {}).get("lon"))
        if not kind or y is None or x is None or (e.get("type"), e.get("id")) in seen:
            continue
        seen.add((e.get("type"), e.get("id")))
        d = round(distance(lat, lon, y, x))
        if d <= RADIUS:
            groups[kind].append({"names": names(tags), "distance": d})
    return {
        k: {"count": len(v), "nearest": sorted(v, key=lambda i: i["distance"])[:3]}
        for k, v in groups.items()
    }


def nearby(db, lat, lon, cached_only=False):
    if config.nearby_source == "off":
        raise HTTPException(503, "Источник данных об инфраструктуре не подключён")
    key = f"v2:{lat:.4f},{lon:.4f}"  # v2: names per language
    row = db.get(NearbyCache, key)
    now = datetime.now(timezone.utc)
    if row and now - row.fetched_at < FRESH:
        return {**row.data, "fetched_at": row.fetched_at}
    if cached_only:
        return None
    try:
        data = {"radius": RADIUS, "groups": summarise(lat, lon, overpass(lat, lon))}
    except Exception:
        if row:
            return {**row.data, "fetched_at": row.fetched_at, "stale": True}
        raise HTTPException(503, "Не удалось получить данные OpenStreetMap. Попробуйте позже.")
    db.execute(
        insert(NearbyCache)
        .values(key=key, data=data, fetched_at=now)
        .on_conflict_do_update(index_elements=["key"], set_={"data": data, "fetched_at": now})
    )
    db.commit()
    return {**data, "fetched_at": now}
