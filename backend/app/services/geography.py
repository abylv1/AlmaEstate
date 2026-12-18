"""Offline point-in-polygon lookup. Unknown and ambiguous locations stay unknown."""

import json
from functools import lru_cache

from shapely import Point, STRtree, prepare
from shapely.geometry import shape

from app.core.config import config


@lru_cache
def boundaries(kind):
    features = json.loads((config.data / f"{kind}.geojson").read_text(encoding="utf8"))["features"]
    shapes = [shape(f["geometry"]) for f in features]
    if any(not geom.is_valid for geom in shapes):
        raise ValueError(f"Invalid polygon in {kind}")
    for geom in shapes:
        prepare(geom)
    return STRtree(shapes), [f["properties"] for f in features]


def locate(kind, lat, lon):
    index, names = boundaries(kind)
    hits = index.query(Point(lon, lat), predicate="within")
    found = {names[i]["nameRu"] for i in hits}
    return found.pop() if len(found) == 1 else None


@lru_cache(maxsize=16000)
def address(lat, lon):
    if lat is None or lon is None:
        return None, None
    return locate("districts", lat, lon), locate("microdistricts", lat, lon)


def near_almaty(lat, lon):
    return lat is not None and lon is not None and 43.05 <= lat <= 43.50 and 76.65 <= lon <= 77.20
