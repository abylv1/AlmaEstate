import csv
import json
from datetime import timedelta
from io import BytesIO

from app.core.config import config
from app.database.session import SessionLocal
from app.models import ChatMessage, ImportRow, Property
from app.services.importer import import_csv, number
from PIL import Image
from sqlalchemy import func, select, update


def test_import_idempotent_and_lossless(isolated, client):
    assert isolated["created"] == 9358 and isolated["repeated_row"] == 360
    assert isolated["floor_exceeds_total"] == 60 and isolated["outside_area"] == 4
    assert isolated["district_matched"] == 9268 and isolated["microdistrict_matched"] == 3771
    assert import_csv() == {"rows": 9358, "skipped": 9358}
    with (
        SessionLocal() as db,
        (config.data / "cleaned_almaty_only.csv").open(encoding="utf-8-sig", newline="") as f,
    ):
        raw = db.scalars(select(ImportRow.raw).order_by(ImportRow.line)).all()
        assert raw == list(csv.DictReader(f))
        assert (
            db.scalar(
                select(func.count()).select_from(Property).where(Property.source_id.is_not(None))
            )
            == 9358
        )
    data = client.get("/api/properties/115").json()
    assert data["lat"] == 50.984644 and data["lon"] == 71.941247 and data["outside"]
    assert data["seller"] is None and data["images"] == [] and data["district"] is None
    assert not data.get("original") and number("", 1, 100) is None and number("NaN", 1, 100) is None


def test_catalog_map_filter_parity(client):
    f = {
        "rooms": 2,
        "district": "Алмалинский район",
        "price_min": 25000000,
        "price_max": 65000000,
        "area_min": 40,
        "area_max": 100,
        "sort": "low",
        "building": "Код 2",
        "q": "алмалинский",
    }
    r = client.get("/api/properties", params=f)
    assert r.status_code == 200, r.text
    page = r.json()
    markers = client.get("/api/markers", params=f).json()
    assert len(markers) == page["total"] > 12
    prices = [p["price"] for p in page["items"]]
    assert prices == sorted(prices)
    for p in page["items"]:
        flag = 1 if p["source"] == "seller" else 0
        assert [*[p[k] for k in ["id", "lat", "lon", "price", "rooms", "area"]], flag] in markers
        assert p["rooms"] == 2 and p["district"] == f["district"] and 40 <= p["area"] <= 100
        assert f["price_min"] <= p["price"] <= f["price_max"]
    page2 = client.get("/api/properties", params={**f, "page": 2}).json()
    assert {p["id"] for p in page["items"]}.isdisjoint({p["id"] for p in page2["items"]})
    assert client.get("/api/properties?price_min=10&price_max=5").status_code == 422
    assert len(client.get("/api/markers").json()) == 9358
    assert client.get("/api/properties?district=__unknown").json()["total"] == 90


def test_auth_csrf_and_permissions(client, accounts):
    assert client.get("/api/admin/users").status_code == 401
    assert (
        client.post(
            "/api/auth/login", headers={"Origin": "https://wrong.example"}, json={}
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/auth/register",
            json={
                "name": "QA",
                "password": "Testing only!",
                "role": "admin",
                "email": "a@example.org",
            },
        ).status_code
        == 422
    )
    with accounts() as buyer, accounts("seller") as seller:
        for c in [buyer, seller]:
            for route in ["users", "reports", "logs", "properties", "overview"]:
                assert c.get("/api/admin/" + route).status_code == 403
            assert c.patch("/api/admin/users/1", json={"enabled": False}).status_code == 403
        assert buyer.get("/api/seller/properties").status_code == 403
        assert seller.request("DELETE", "/api/properties/1?version=1", json={}).status_code == 403
        assert buyer.get("/api/auth/me").json()["role"] == "buyer"
        cookie = buyer.cookies["alma_session"]
        assert buyer.post("/api/auth/logout", json={}).is_success
        assert (
            buyer.get("/api/favorites", headers={"cookie": "alma_session=" + cookie}).status_code
            == 401
        )


def test_preferences_password(accounts):
    with accounts() as buyer:
        assert buyer.put("/api/favorites/10", json={}).is_success
        assert buyer.put("/api/favorites/10", json={}).is_success
        assert buyer.get("/api/favorites").json()["total"] == 1
        assert buyer.get("/api/properties/10").json()["favorite"]
        assert buyer.request("DELETE", "/api/favorites/10", json={}).is_success
        assert buyer.get("/api/favorites").json()["total"] == 0
        for _ in range(2):
            assert (
                buyer.post("/api/history", json={"rooms": "3", "area_min": "50"}).status_code == 200
            )
        assert len(buyer.get("/api/history").json()) == 1
        assert buyer.request("DELETE", "/api/history", json={}).is_success
        assert buyer.get("/api/history").json() == []
        assert (
            buyer.put("/api/auth/me", json={"name": "Диана", "bio": "Алматы"}).json()["name"]
            == "Диана"
        )
        user = buyer.get("/api/auth/me").json()
        assert buyer.put(
            "/api/auth/password",
            json={"current": "Test password 000!", "password": "New password 001!"},
        ).is_success
        assert buyer.post(
            "/api/auth/login", json={"email": user["email"], "password": "New password 001!"}
        ).is_success
        assert (
            buyer.post("/api/properties/12/inquiries", json={"message": "Здравствуйте"}).status_code
            == 409
        )


# Synthetic solid-color byte fixtures never leave the temporary test schema or appear in the application.
def stored():
    """Number of stored photo files, wherever MEDIA_STORAGE keeps them."""
    if config.media_storage == "database":
        from app.database.session import SessionLocal
        from app.models import MediaFile
        from sqlalchemy import func, select

        with SessionLocal() as db:
            return db.scalar(select(func.count()).select_from(MediaFile))
    return len(list(config.media.glob("*.webp")))


def image(color):
    b = BytesIO()
    Image.new("RGB", (160, 120), color).save(b, "PNG")
    return ("files", ("test.png", b.getvalue(), "image/png"))


sample = {
    "title": "Интеграционный тест",
    "description": "Только тестовая запись",
    "price": 23456000,
    "rooms": 2,
    "area": 50.5,
    "lat": 43.25,
    "lon": 76.92,
    "year": 2001,
    "floor": 2,
    "floors": 7,
    "district": "Алмалинский район",
    "microdistrict": "Тест",
    "building": "Панельный",
    "renovation": "Хороший",
    "furniture": "Без мебели",
    "bathroom": "Раздельный",
    "mortgage": "Возможна",
}


def listing(c, body, files, path="/api/properties", method="POST"):
    return c.request(method, path, data={"payload": json.dumps(body)}, files=files)


def test_upload_limits_and_rollback(accounts):
    with accounts("seller") as seller:
        for body, files in [
            (sample, []),
            ({**sample, "floor": 10}, [image("red")]),
            ({**sample, "lon": 100}, [image("red")]),
            (sample, [image("red"), ("files", ("bad.jpg", b"not a picture", "image/jpeg"))]),
            (sample, [("files", ("large.png", b"x" * (8 * 1024 * 1024 + 1), "image/png"))]),
        ]:
            r = listing(seller, body, files)
            assert r.status_code == 422, r.text
        assert not stored()
        assert seller.get("/api/seller/overview").json()["total"] == 0


def test_lifecycle(client, accounts):
    with (
        accounts("seller") as owner,
        accounts("seller") as other,
        accounts() as buyer,
        accounts("admin") as admin,
    ):
        saved = listing(owner, {**sample, "main": 1}, [image("red"), image("blue")])
        assert saved.status_code == 201, saved.text
        ident = saved.json()["id"]
        path = f"/api/properties/{ident}"
        detail = owner.get(path).json()
        assert detail["status"] == "pending"
        assert client.get(path).status_code == 404
        assert other.get(path).status_code == 404
        img = detail["images"][0]
        assert client.get(img["url"]).status_code == 404
        assert (
            owner.patch(path + "/status", json={"status": "published", "revision": 1}).status_code
            == 403
        )
        assert admin.get("/api/admin/properties?status=pending").json()["total"] == 1

        def set_status(c, status, rev, **kw):
            return c.patch(path + "/status", json=dict(status=status, revision=rev, **kw))

        assert set_status(admin, "rejected", 1, note="Нужно уточнить").is_success
        assert owner.get(path).json()["note"] == "Нужно уточнить"
        patch = {**sample, "revision": 2, "keep": [v["id"] for v in detail["images"]]}
        assert listing(owner, patch, [], path, "PUT").json()["status"] == "pending"
        assert set_status(admin, "published", 3).is_success
        assert set_status(admin, "published", 3).status_code == 409
        assert buyer.get(path).status_code == 200
        response = client.get(img["url"] + "?small=true")
        assert response.headers["content-type"] == "image/webp"
        assert Image.open(BytesIO(response.content)).getpixel((0, 0))[2] > 230
        assert client.get("/api/properties?source=seller").json()["total"] == 1
        assert other.request("DELETE", path + "?version=4", json={}).status_code == 403
        assert buyer.put("/api/favorites/" + str(ident), json={}).is_success
        for _ in range(2):
            assert buyer.post(path + "/view", json={}).is_success
        msg = buyer.post(path + "/inquiries", json={"message": "Хочу посмотреть"}).json()
        assert (
            other.patch("/api/inquiries/" + str(msg["id"]), json={"status": "closed"}).status_code
            == 404
        )
        assert owner.patch(
            "/api/inquiries/" + str(msg["id"]), json={"status": "answered", "reply": "Хорошо"}
        ).is_success
        assert buyer.get("/api/inquiries").json()[0]["reply"] == "Хорошо"
        # Chat: both sides write, delete for everyone, clear history, admin sees no text.
        assert admin.post("/api/chats", json={"property_id": ident}).status_code == 403
        assert owner.post("/api/chats", json={"property_id": ident}).status_code == 409
        chat = buyer.post("/api/chats", json={"property_id": ident}).json()["id"]
        assert buyer.post("/api/chats", json={"property_id": ident}).json()["id"] == chat
        url = "/api/chats/" + str(chat)
        first = buyer.post(url + "/messages", json={"text": "Здравствуйте"}).json()
        assert owner.get("/api/chats/unread").json()["unread"] == 1
        reply = owner.post(url + "/messages", json={"text": "Добрый ден"}).json()
        fixed = owner.patch(url + "/messages/" + str(reply["id"]), json={"text": "Добрый день"}).json()
        assert fixed["edited"] and fixed["text"] == "Добрый день"
        assert buyer.patch(url + "/messages/" + str(reply["id"]), json={"text": "x"}).status_code == 404
        assert other.get(url).status_code == 404
        assert owner.request("DELETE", url + "/messages/" + str(first["id"]), json={}).status_code == 404
        assert buyer.request("DELETE", url + "/messages/" + str(first["id"]), json={}).is_success
        seen = owner.get(url).json()["messages"]
        assert seen[0] == {**seen[0], "deleted": True, "text": None} and seen[1]["text"] == "Добрый день"
        assert owner.get("/api/chats/unread").json()["unread"] == 0
        listed = admin.get("/api/admin/chats").json()["items"][0]
        assert listed["messages"] == 2 and "text" not in str(listed).lower().replace("title", "")
        assert buyer.post(url + "/clear", json={}).json()["removed"] is False
        assert buyer.get(url).json()["messages"] == []
        assert len(owner.get(url).json()["messages"]) == 2
        assert owner.post(url + "/clear", json={}).json()["removed"] is True
        assert buyer.get(url).status_code == 404
        chat = buyer.post("/api/chats", json={"property_id": ident}).json()["id"]
        buyer.post("/api/chats/" + str(chat) + "/messages", json={"text": "Квартира продана?"})
        assert admin.request("DELETE", "/api/admin/chats/" + str(chat), json={}).is_success
        assert buyer.get("/api/chats").json() == []
        # Time limits: edit within 15 minutes, delete for everyone within 48 hours.
        chat = buyer.post("/api/chats", json={"property_id": ident}).json()["id"]
        url = "/api/chats/" + str(chat)
        old = buyer.post(url + "/messages", json={"text": "Старое"}).json()["id"]
        with SessionLocal.begin() as db:
            db.execute(
                update(ChatMessage)
                .where(ChatMessage.id == old)
                .values(created_at=func.now() - timedelta(minutes=20))
            )
        assert buyer.patch(url + "/messages/" + str(old), json={"text": "Новое"}).status_code == 409
        assert buyer.request("DELETE", url + "/messages/" + str(old), json={}).is_success
        late = buyer.post(url + "/messages", json={"text": "Совсем старое"}).json()["id"]
        with SessionLocal.begin() as db:
            db.execute(
                update(ChatMessage)
                .where(ChatMessage.id == late)
                .values(created_at=func.now() - timedelta(hours=49))
            )
        assert buyer.request("DELETE", url + "/messages/" + str(late), json={}).status_code == 409
        assert admin.request("DELETE", url.replace("/api/", "/api/admin/"), json={}).is_success
        assert (
            buyer.post(path + "/reports", json={"message": "Уточните описание"}).status_code == 201
        )
        report = admin.get("/api/admin/reports?status=open").json()["items"][0]
        assert admin.patch(
            "/api/admin/reports/" + str(report["id"]) + "?status=resolved", json={}
        ).is_success
        stats = owner.get("/api/seller/overview").json()
        assert stats["likes"] == stats["views"] == stats["inquiries"] == 1
        stats = admin.get("/api/admin/overview?days=7").json()
        assert stats["new"] == 1 and stats["active"] >= 4 and stats["published"] == 9359
        assert len(stats["charts"]) == 6 and sum(r[1] for r in stats["charts"]["districts"]) == 9359
        assert admin.get("/api/admin/logs?role=seller").json()["total"] > 0
        assert set_status(owner, "inactive", 4).is_success
        assert client.get(img["url"]).status_code == 404
        assert set_status(owner, "pending", 5).is_success
        assert listing(
            owner, {**sample, "revision": 6, "keep": [img["id"]]}, [], path, "PUT"
        ).is_success
        assert stored() == 2
        assert set_status(admin, "published", 7).is_success
        uid = owner.get("/api/auth/me").json()["id"]
        assert admin.patch("/api/admin/users/" + str(uid), json={"enabled": False}).is_success
        assert owner.get("/api/seller/overview").status_code == 401
        assert client.get(path).status_code == 404
        assert admin.patch("/api/admin/users/" + str(uid), json={"enabled": True}).is_success
        assert owner.get("/api/seller/overview").status_code == 401
        assert client.get(path).is_success
        assert admin.request("DELETE", path + "?version=8", json={}).is_success
        assert client.get(path).status_code == 404
        assert not stored()


def test_admin_import_edit_without_overwriting_source(accounts):
    with accounts("admin") as admin:
        a = admin.get("/api/properties/5").json()
        payload = {k: a[k] for k in sample}
        payload.update(revision=a["revision"], description="Комментарий к источнику")
        resp = listing(admin, payload, [], "/api/properties/5", "PUT")
        assert resp.is_success, resp.text
        import_csv()
        new = admin.get("/api/properties/5").json()
        assert new["original"] == a["original"] and new["description"] == payload["description"]
        assert admin.get("/api/admin/properties?source=flagged").json()["total"] >= 360


def test_rate_limit(client):
    for i in range(19):
        response = client.post("/api/auth/login", json={})
    assert response.status_code == 429 and "retry-after" in response.headers


def test_settings_and_schema(client, accounts):
    options = {"notice": "Только для теста", "support_email": "help@example.org"}
    assert client.put("/api/admin/settings", json=options).status_code == 401
    with accounts("admin") as admin:
        assert admin.put("/api/admin/settings", json=options).json() == options
    assert client.get("/api/options").json()["notice"] == options["notice"]
    docs = client.get("/api/openapi.json").json()
    assert "Listing" in docs["components"]["schemas"]
    assert docs["paths"]["/api/properties"]["post"]["security"] == [{"AlmaHeader": []}]


def test_admin_password_reset_and_delete_user(client, accounts):
    with accounts("seller") as owner, accounts() as buyer, accounts("admin") as admin:
        saved = listing(owner, {**sample, "main": 0}, [image("red")])
        assert saved.status_code == 201, saved.text
        path = "/api/properties/" + str(saved.json()["id"])
        me = owner.get("/api/auth/me").json()
        uid = str(me["id"])
        assert buyer.post("/api/admin/users/" + uid + "/password", json={}).status_code == 403
        assert buyer.request("DELETE", "/api/admin/users/" + uid, json={}).status_code == 403
        admin_id = str(admin.get("/api/auth/me").json()["id"])
        assert admin.request("DELETE", "/api/admin/users/" + admin_id, json={}).status_code == 403
        issued = admin.post("/api/admin/users/" + uid + "/password", json={})
        assert issued.is_success, issued.text
        password = issued.json()["password"]
        assert len(password) == 10
        assert owner.get("/api/seller/overview").status_code == 401
        assert client.post(
            "/api/auth/login", json={"email": me["email"], "password": "Test password 000!"}
        ).status_code == 401
        assert client.post(
            "/api/auth/login", json={"email": me["email"], "password": password}
        ).is_success
        assert admin.request("DELETE", "/api/admin/users/" + uid, json={}).is_success
        assert admin.get(path).status_code == 404
        assert not stored()
        assert admin.request("DELETE", "/api/admin/users/" + uid, json={}).status_code == 404
        assert client.post(
            "/api/auth/login", json={"email": me["email"], "password": password}
        ).status_code == 401
