import secrets
import time
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from hmac import new as hmac
from typing import Annotated

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from app.core.config import config
from app.database.session import DB, SessionLocal
from app.models import Log, Login, Rate, User

hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
dummy_hash = hasher.hash(secrets.token_urlsafe(32))
secret = config.jwt_secret.get_secret_value()
COOKIE = "alma_session"


def now():
    return datetime.now(UTC)


def fingerprint(value):
    return hmac(secret.encode(), value.encode(), sha256).hexdigest()


def check(stored, password):
    try:
        return hasher.verify(stored, password)
    except (VerificationError, InvalidHashError):
        return False


def audit(db, user, action, target):
    db.add(Log(actor=user.id, action=action, target=str(target)))


def client_ip(request: Request):
    """Behind Netlify -> Render every request comes from the proxy, so read the real IP."""
    if config.proxy_client_ip:
        real = request.headers.get("x-nf-client-connection-ip")
        if real:
            return real.strip()[:64]
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else "local"


def limit(group, maximum=15, window=300):
    """Shared atomic fixed-window counters. Commit even when the request will be rejected."""

    def throttle(request: Request):
        t = int(time.time())
        key = fingerprint(f"{group}:{client_ip(request)}:{t // window}")
        stmt = insert(Rate).values(key=key, hits=1, expires=t + window)
        with SessionLocal.begin() as db:
            visits = db.scalar(
                stmt.on_conflict_do_update(
                    index_elements=[Rate.key], set_={"hits": Rate.hits + 1}
                ).returning(Rate.hits)
            )
            if secrets.randbelow(100) == 0:
                db.execute(delete(Rate).where(Rate.expires < t))
                db.execute(delete(Login).where(Login.expires_at < now()))
        if visits > maximum:
            raise HTTPException(
                429,
                "Слишком много запросов. Попробуйте позже.",
                headers={"Retry-After": str(window - t % window)},
            )

    return Depends(throttle)


def issue(db, user, response: Response):
    token_id = secrets.token_urlsafe(32)
    current = now()
    expiry = current + timedelta(hours=config.session_hours)
    db.add(Login(token_id=token_id, user_id=user.id, expires_at=expiry))
    user.last_seen = current
    token = jwt.encode(
        {
            "sub": str(user.id),
            "jti": token_id,
            "iat": current,
            "exp": expiry,
            "iss": "almaestate",
            "aud": "web",
        },
        secret,
        algorithm="HS256",
    )
    response.set_cookie(
        COOKIE,
        token,
        httponly=True,
        secure=config.secure_cookie,
        samesite="lax",
        max_age=3600 * config.session_hours,
        path="/",
    )


def optional_user(request: Request, db: DB):
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        claims = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            issuer="almaestate",
            audience="web",
            options={"require": ["iat", "exp", "jti", "sub"]},
        )
        ident = int(claims["sub"])
    except (jwt.PyJWTError, TypeError, ValueError):
        return None
    user = db.scalar(
        select(User)
        .join(Login)
        .where(
            Login.token_id == claims["jti"],
            Login.expires_at > now(),
            User.id == ident,
            User.enabled.is_(True),
        )
    )
    if user:
        request.state.jti = claims["jti"]
        if not user.last_seen or user.last_seen < now() - timedelta(seconds=45):
            db.execute(update(User).where(User.id == user.id).values(last_seen=now()))
            db.commit()
    return user


Visitor = Annotated[User | None, Depends(optional_user)]


def required(user: Visitor):
    if not user:
        raise HTTPException(401, "Войдите в аккаунт")
    return user


Member = Annotated[User, Depends(required)]


def roles(*allowed):
    def guard(user: Member):
        if user.role not in allowed:
            raise HTTPException(403, "Недостаточно прав")
        return user

    return Depends(guard)


Admin = Annotated[User, roles("admin")]
Seller = Annotated[User, roles("seller")]
Publisher = Annotated[User, roles("seller", "admin")]
