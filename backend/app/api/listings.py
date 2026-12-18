from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy import func, select

from app.core.security import Publisher, Seller, Visitor, audit, limit, now
from app.database.session import DB
from app.models import Chat, District, Favorite, Inquiry, Photo, View
from app.models import Property as P
from app.schemas import Action, Listing, Reply, Status
from app.services import media
from app.services.catalog import catalog_page, fetch, manageable, revision
from app.services.geography import near_almaty

router = APIRouter(tags=["Объявления"])
Files = Annotated[list[UploadFile] | None, File(description="До 12 фотографий, каждая до 8 МБ")]
Payload = Annotated[str, Form(description="JSON по схеме Listing. См. docs/API.md")]


def submit(db, u, p, payload, files):
    try:
        data = Listing.model_validate_json(payload)
    except ValidationError as exc:
        raise HTTPException(
            422,
            "Проверьте поле "
            + str(exc.errors()[0]["loc"][0] if exc.errors()[0]["loc"] else "формы"),
        )
    if not data.title.strip() or len(data.title.strip()) < 4:
        raise HTTPException(422, "Укажите заголовок")
    seller_listing = p.seller_id is not None
    if seller_listing:
        required = [
            "description",
            "district",
            "microdistrict",
            "year",
            "floor",
            "floors",
            "building",
            "renovation",
            "furniture",
            "bathroom",
            "mortgage",
        ]
        if not all(str(getattr(data, k) or "").strip() for k in required):
            raise HTTPException(422, "Заполните характеристики объекта")
        if not near_almaty(data.lat, data.lon):
            raise HTTPException(422, "Выберите точку в Алматы")
        if data.floor > data.floors:
            raise HTTPException(422, "Этаж выше этажности дома")
    if data.district and not db.get(District, data.district):
        raise HTTPException(422, "Неизвестный район")
    current = {i.id: i for i in p.images}
    if not set(data.keep) <= current.keys() or len(set(data.keep)) != len(data.keep):
        raise HTTPException(422, "Список фотографий устарел")
    total = len(data.keep) + len(files)
    if total > media.MAX_PHOTOS or (total == 0 and seller_listing) or data.main >= max(1, total):
        raise HTTPException(422, "Добавьте от 1 до 12 фотографий и выберите обложку")
    retired = [photo.key for i, photo in current.items() if i not in data.keep]
    added = []
    create = p.id is None
    if not create:
        revision(p, data.revision)
        p.revision += 1
    for key, value in data.model_dump(exclude={"main", "keep", "revision"}).items():
        setattr(p, key, value.strip() if isinstance(value, str) else value)
    if u.role != "admin":
        p.status = "pending"
        p.note = None
    p.updated_at = now()
    try:
        for f in files:
            added.append(media.store(f))
        new = [current[i] for i in data.keep] + [Photo(key=k) for k in added]
        if new:
            new.insert(0, new.pop(data.main))
        for index, photo in enumerate(new):
            photo.position = index
        p.images = new
        db.add(p)
        db.flush()
        audit(db, u, "Создание объявления" if create else "Изменение объявления", p.id)
        db.commit()
    except Exception:
        db.rollback()
        media.remove(added)
        raise
    media.remove(retired)
    return {"id": p.id, "status": p.status, "revision": p.revision}


@router.post("/properties", status_code=201, dependencies=[limit("upload", 30, 600)])
def create(user: Seller, db: DB, payload: Payload, files: Files = None):
    return submit(db, user, P(seller_id=user.id), payload, files or [])


@router.put("/properties/{ident}", dependencies=[limit("upload", 30, 600)])
def edit(ident: int, user: Publisher, db: DB, payload: Payload, files: Files = None):
    return submit(db, user, manageable(db, ident, user), payload, files or [])


@router.get("/photos/{ident}")
def photo(ident: int, user: Visitor, db: DB, small: bool = False):
    img = db.get(Photo, ident)
    if not img:
        raise HTTPException(404, "Фото не найдено")
    fetch(db, img.property_id, user)
    data = media.read(img.key, small)
    if data is None:
        raise HTTPException(404, "Файл недоступен")
    return Response(
        data, media_type="image/webp", headers={"Cache-Control": "private, no-cache"}
    )


@router.patch("/properties/{ident}/status")
def status(ident: int, body: Action, db: DB, user: Publisher):
    p = manageable(db, ident, user)
    revision(p, body.revision)
    if user.role == "seller" and not (
        body.status == "inactive"
        and p.status in ("pending", "published")
        or body.status == "pending"
        and p.status == "inactive"
    ):
        raise HTTPException(403, "Опубликовать объект может только администратор")
    if body.status == "published" and p.seller_id and not p.seller.enabled:
        raise HTTPException(409, "Аккаунт продавца заблокирован")
    if body.status == "rejected" and not (body.note or "").strip():
        raise HTTPException(422, "Укажите причину отказа")
    p.status = body.status
    p.note = body.note if body.status == "rejected" else None
    p.revision += 1
    p.updated_at = now()
    audit(db, user, "Статус · " + p.status, ident)
    db.commit()
    return {"status": p.status, "revision": p.revision}


@router.delete("/properties/{ident}")
def delete_property(ident: int, db: DB, user: Publisher, version: int = Query(gt=0)):
    p = manageable(db, ident, user)
    revision(p, version)
    keys = [i.key for i in p.images]
    db.delete(p)
    audit(db, user, "Удаление объявления", ident)
    db.commit()
    media.remove(keys)
    return {"ok": True}


@router.get("/seller/properties")
def own(user: Seller, db: DB, status: Status | None = None, page: int = Query(1, ge=1, le=1000000)):
    clauses = [P.seller_id == user.id]
    if status:
        clauses.append(P.status == status)
    return catalog_page(db, user, clauses, P.updated_at.desc(), page, 12, True)


@router.get("/seller/overview")
def overview(user: Seller, db: DB):
    def count(m):
        return db.scalar(
            select(func.count())
            .select_from(m)
            .join(P, m.property_id == P.id)
            .where(P.seller_id == user.id)
        )

    statuses = dict(
        db.execute(
            select(P.status, func.count()).where(P.seller_id == user.id).group_by(P.status)
        ).all()
    )
    return {
        "total": sum(statuses.values()),
        "published": statuses.get("published", 0),
        "pending": statuses.get("pending", 0),
        "views": count(View),
        "likes": count(Favorite),
        "inquiries": db.scalar(select(func.count()).where(Chat.seller_id == user.id))
        + count(Inquiry),
    }


@router.patch("/inquiries/{ident}")
def reply(ident: int, body: Reply, user: Seller, db: DB):
    i = db.scalar(select(Inquiry).join(P).where(Inquiry.id == ident, P.seller_id == user.id))
    if not i:
        raise HTTPException(404, "Обращение не найдено")
    if body.status == "answered" and not (body.reply or "").strip():
        raise HTTPException(422, "Напишите ответ")
    i.status = body.status
    if body.reply:
        i.reply = body.reply.strip()
    db.commit()
    return {"status": i.status}
