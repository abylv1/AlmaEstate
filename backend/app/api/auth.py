from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.core.config import config
from app.core.security import (
    COOKIE,
    Member,
    Visitor,
    audit,
    check,
    dummy_hash,
    hasher,
    issue,
    limit,
)
from app.database.session import DB
from app.models import Login, User
from app.schemas import Credentials, PasswordChange, Profile, Registration

router = APIRouter(prefix="/auth", tags=["Аккаунт"])


def public_account(u):
    return {"id": u.id, "name": u.name, "phone": u.phone, "bio": u.bio, "role": u.role}


def account(u):
    return {
        **public_account(u),
        "email": u.email,
        "created_at": u.created_at,
        "enabled": u.enabled,
        "last_seen": u.last_seen,
    }


@router.get("/me")
def me(user: Visitor):
    return account(user) if user else None


@router.post("/register", status_code=201, dependencies=[limit("register", 10, 600)])
def register(body: Registration, db: DB, response: Response):
    u = User(
        email=body.email.lower(),
        name=body.name,
        role=body.role,
        password_hash=hasher.hash(body.password),
        phone=body.phone,
    )
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "Этот электронный адрес уже зарегистрирован")
    issue(db, u, response)
    audit(db, u, "Регистрация", u.role)
    db.commit()
    return account(u)


@router.post("/login", dependencies=[limit("login", 18)])
def login(body: Credentials, db: DB, response: Response):
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    if not check(u.password_hash if u else dummy_hash, body.password) or not u or not u.enabled:
        raise HTTPException(401, "Проверьте данные для входа и доступ к аккаунту")
    if hasher.check_needs_rehash(u.password_hash):
        u.password_hash = hasher.hash(body.password)
    issue(db, u, response)
    audit(db, u, "Вход", u.role)
    db.commit()
    return account(u)


@router.post("/logout")
def logout(user: Visitor, db: DB, request: Request, response: Response):
    if user:
        db.execute(delete(Login).where(Login.token_id == request.state.jti))
        db.commit()
    response.delete_cookie(COOKIE, path="/", secure=config.secure_cookie)
    return {"ok": True}


@router.put("/me")
def update_profile(body: Profile, user: Member, db: DB):
    for key, value in body.model_dump().items():
        setattr(user, key, value)
    db.commit()
    return account(user)


@router.put("/password", dependencies=[limit("password", 8)])
def change(body: PasswordChange, user: Member, db: DB, response: Response):
    if not check(user.password_hash, body.current):
        raise HTTPException(400, "Неверный текущий пароль")
    user.password_hash = hasher.hash(body.password)
    db.execute(delete(Login).where(Login.user_id == user.id))
    issue(db, user, response)
    audit(db, user, "Смена пароля", user.role)
    db.commit()
    return {"ok": True}
