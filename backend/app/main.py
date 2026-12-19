from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api import admin, auth, catalog, chats, listings, market
from app.core.config import config
from app.database.session import DB
from app.schemas import Listing

app = FastAPI(
    title="AlmaEstate",
    version="1.0.0",
    description="Недвижимость Алматы. Для POST, PUT, DELETE и PATCH нужен заголовок X-Alma: 1. "
    "Авторизация через cookie alma_session. Примеры multipart см. в docs/API.md.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
app.add_middleware(GZipMiddleware, minimum_size=1500, compresslevel=5)


@app.middleware("http")
async def security(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        # PUBLIC_ORIGIN may list several sites separated by commas (e.g. Netlify + own domain).
        expected = {
            o.strip().rstrip("/")
            for o in (config.public_origin or str(request.base_url)).split(",")
            if o.strip()
        }
        if request.headers.get("x-alma") != "1" or (origin and origin.rstrip("/") not in expected):
            return JSONResponse({"detail": "Запрос с другого сайта запрещён"}, 403)
        size = request.headers.get("content-length")
        if not size or not size.isdigit() or len(size) > 10 or int(size) > 102 * 1024 * 1024:
            return JSONResponse({"detail": "Укажите размер запроса до 102 МБ"}, 413)
    res = await call_next(request)
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["X-Frame-Options"] = "DENY"
    res.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/api/"):
        res.headers.setdefault("Cache-Control", "private, no-store")
    else:
        res.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            "font-src 'self' data:; img-src 'self' data: blob: https://tile.openstreetmap.org; object-src 'none'; "
            "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
        )
    return res


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    err = exc.errors()[0]
    field = ".".join(map(str, err["loc"][1:]))
    message = str(err["msg"]).removeprefix("Value error, ")
    return JSONResponse({"detail": "Проверьте данные " + field + " · " + message[:180]}, 422)


for section in (auth, catalog, listings, chats, market, admin):
    app.include_router(section.router, prefix="/api")


@app.get("/api/health", tags=["Сервис"])
def health(db: DB):
    db.execute(text("SELECT id FROM properties LIMIT 1"))
    return {"ok": True}


if (config.web / "index.html").is_file():
    app.mount("/assets", StaticFiles(directory=config.web / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Маршрут не найден")
        static = {"almaty.webp", "brand.svg", "city.json", "labels.json", "theme.js"}
        if path in static:
            return FileResponse(
                config.web / path,
                media_type="text/javascript" if path.endswith(".js") else None,
                headers={"Cache-Control": "public, max-age=86400"},
            )
        return FileResponse(config.web / "index.html", headers={"Cache-Control": "no-cache"})


# Swagger's Authorize button can also set the explicit same-origin header.
_base_schema = app.openapi


def schema():
    result = _base_schema()
    c = result.setdefault("components", {})
    c.setdefault("schemas", {})["Listing"] = Listing.model_json_schema()
    c.setdefault("securitySchemes", {})["AlmaHeader"] = {
        "type": "apiKey",
        "in": "header",
        "name": "X-Alma",
        "description": "Введите 1 для запросов на изменение.",
    }
    for methods in result["paths"].values():
        for verb, operation in methods.items():
            if verb in {"post", "put", "patch", "delete"}:
                operation["security"] = [{"AlmaHeader": []}]
    return result


app.openapi = schema
