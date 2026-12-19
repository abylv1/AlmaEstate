from types import SimpleNamespace

import pytest
from app.core.config import config
from app.services import market, nearby

ALMALY = "Алмалинский район"


@pytest.fixture
def medians(monkeypatch):
    table = {"A": (500_000.0, 5), "B": (500_000.0, 4), "Z": (0.0, 9)}
    monkeypatch.setattr(market, "district_medians", lambda db: table)
    monkeypatch.setattr(market, "source_info", lambda db: {"exported": None})
    return table


def flat(price, area, district="A", source="csv:1"):
    return SimpleNamespace(price=price, area=area, district=district, source_id=source)


def test_benchmark_rules(medians):
    below = market.benchmark(None, flat(45_800_000, 100))  # 458 000 ₸/м²
    assert below["status"] == "below" and below["deviation"] == -8.4 and below["count"] == 5
    above = market.benchmark(None, flat(51_600_000, 100))
    assert above["status"] == "above" and above["deviation"] == 3.2
    level = market.benchmark(None, flat(50_001_000, 100))  # +0.002 % rounds to the median
    assert level["status"] == "level" and level["deviation"] == 0.0
    assert market.benchmark(None, flat(45_000_000, 100, "B"))["status"] == "insufficient"  # 4 records
    four = market.benchmark(None, flat(45_000_000, 100, "B"))
    assert four["deviation"] is None and four["reason"] == "small_sample"
    zero = market.benchmark(None, flat(45_000_000, 0))
    assert zero["status"] == "insufficient" and zero["ppm"] is None and zero["deviation"] is None
    unknown = market.benchmark(None, flat(45_000_000, 100, None))
    assert unknown["reason"] == "unknown_district" and unknown["median"] is None
    assert market.benchmark(None, flat(45_000_000, 100, "Z"))["status"] == "insufficient"  # median 0
    assert market.benchmark(None, flat(1, 50))["reason"] == "invalid_record"  # placeholder price
    seller = market.benchmark(None, flat(45_000_000, 100, source=None))
    assert seller["own_source"] == "seller" and seller["status"] == "below"


def test_control_example(client):
    q = {"budget": 30_000_000, "rooms": 2, "area_min": 45, "area_max": 45, "district": ALMALY}
    s = client.get("/api/market/budget", params=q).json()["similar"]
    assert (s["count"], s["price"], s["ppm"], s["within_budget"]) == (32, 34_700_000, 771_111, 3)
    wider = client.get("/api/market/budget", params={**q, "budget": 10**9}).json()["similar"]
    assert wider["ppm"] == s["ppm"]  # the budget never changes the median of similar flats
    assert s["ppm"] != s["district_median"]


def test_district_table(client):
    d = client.get("/api/market/districts").json()
    rows = {r["district"]: r for r in d["districts"]}
    assert len(rows) == 8 and d["excluded"] > 0
    a = rows[ALMALY]
    assert sum(a["bands"]) == a["count"] and a["p25"] <= a["median"] <= a["p75"]
    detail = client.get("/api/properties/3").json()["market"]  # an Almaly archive record
    assert detail["district"] == ALMALY and detail["median"] == a["median"]
    assert detail["count"] == a["count"]


def test_budget_counts_match_catalog(client):
    q = {"budget": 30_000_000, "rooms": 2}
    rows = client.get("/api/market/budget", params=q).json()["districts"]
    almaly = next(r for r in rows if r["district"] == ALMALY)
    page = client.get("/api/properties", params={"district": ALMALY, "rooms": 2, "price_max": 30_000_000})
    assert almaly["csv"] + almaly["seller"] == page.json()["total"]


@pytest.mark.parametrize(
    "f",
    [{}, {"district": ALMALY}, {"district": ALMALY, "rooms": 2, "price_max": 30_000_000}, {"below_median": "true"}],
)
def test_list_and_map_share_one_selection(client, f):
    page = client.get("/api/properties", params=f).json()
    markers = client.get("/api/markers", params=f).json()
    with_coords = client.get("/api/properties", params=f).json()["total"]
    assert page["sources"]["csv"] + page["sources"]["seller"] == page["total"] == with_coords
    assert len(markers) <= page["total"]


def test_below_median_and_ppm_sort(client):
    items = client.get("/api/properties", params={"below_median": "true", "district": ALMALY, "size": 48}).json()
    median = client.get("/api/market/districts").json()
    m = next(r for r in median["districts"] if r["district"] == ALMALY)["median"]
    assert items["total"] > 0 and all(i["price"] / i["area"] < m for i in items["items"])
    low = client.get("/api/properties", params={"sort": "ppm_low", "size": 48}).json()["items"]
    values = [i["price"] / i["area"] for i in low]
    assert values == sorted(values)


def test_compare(client):
    r = client.get("/api/compare", params={"ids": "3,3,2,999999"}).json()
    assert [i["id"] for i in r["items"]] == [3, 2] and r["missing"] == [999999]
    assert all("market" in i for i in r["items"])
    assert client.get("/api/compare", params={"ids": "1,2,3,4"}).json()["items"].__len__() == 3
    assert client.get("/api/compare", params={"ids": "x"}).status_code == 422


def test_nearby(client, monkeypatch):
    lat, lon = 43.25, 76.92
    elements = [
        {"type": "node", "id": 1, "lat": 43.2545, "lon": 76.92, "tags": {"amenity": "school", "name": "Школа", "name:en": "School"}},
        {"type": "way", "id": 2, "center": {"lat": 43.251, "lon": 76.92}, "tags": {"leisure": "park"}},
        {"type": "node", "id": 3, "lat": 43.27, "lon": 76.92, "tags": {"amenity": "school"}},  # ~2.2 km
        {"type": "node", "id": 1, "lat": 43.2545, "lon": 76.92, "tags": {"amenity": "school"}},  # duplicate
    ]
    s = nearby.summarise(lat, lon, elements)
    assert s["school"]["count"] == 1 and 495 <= s["school"]["nearest"][0]["distance"] <= 505
    assert s["park"]["count"] == 1 and s["museum"]["count"] == 0
    assert s["school"]["nearest"][0]["names"] == {"ru": "Школа", "kk": None, "en": "School"}
    assert nearby.names({"name": "Americano"}) == {"ru": "Americano", "kk": "Americano", "en": "Americano"}
    assert nearby.names({"name": "Әл-Фараби мектебі"})["ru"] is None
    calls = []
    monkeypatch.setattr(nearby, "overpass", lambda y, x: calls.append(1) or elements)
    ident = next(i["id"] for i in client.get("/api/properties").json()["items"] if i["lat"] is not None)
    first = client.get(f"/api/properties/{ident}/nearby").json()
    again = client.get(f"/api/properties/{ident}/nearby").json()
    assert len(calls) == 1 and first["groups"] == again["groups"]  # cached
    monkeypatch.setattr(config, "nearby_source", "off")
    assert client.get(f"/api/properties/{ident}/nearby").status_code == 503
