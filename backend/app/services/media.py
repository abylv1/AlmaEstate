"""Never serve uploaded bytes directly. Keep only re-encoded files with opaque server keys."""

import io
import logging
import warnings
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import config

MAX_PHOTOS = 12
MAX_SIZE = 8 * 1024 * 1024
FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


def path(key: str, small: bool = False) -> Path:
    return config.media / (key + (".thumb.webp" if small else ".webp"))


def in_db():
    return config.media_storage == "database"


def read(key: str, small: bool = False) -> bytes | None:
    if in_db():
        from app.database.session import SessionLocal
        from app.models import MediaFile

        with SessionLocal() as db:
            row = db.get(MediaFile, (key, small))
            return row.data if row else None
    file = path(key, small)
    return file.read_bytes() if file.is_file() else None


def remove(keys):
    keys = list(keys)
    if not keys:
        return
    if in_db():
        from sqlalchemy import delete

        from app.database.session import SessionLocal
        from app.models import MediaFile

        try:
            with SessionLocal.begin() as db:
                db.execute(delete(MediaFile).where(MediaFile.key.in_(keys)))
        except Exception:
            logging.getLogger(__name__).exception("Failed to remove media %s", keys)
        return
    for key in keys:
        for small in [True, False]:
            try:
                path(key, small).unlink(missing_ok=True)
            except OSError:
                logging.getLogger(__name__).exception("Failed to remove media %s", key)


def _save(key, files):
    if in_db():
        from app.database.session import SessionLocal
        from app.models import MediaFile

        with SessionLocal.begin() as db:
            db.add_all(MediaFile(key=key, small=small, data=data) for small, data in files)
        return
    for small, data in files:
        path(key, small).write_bytes(data)


def store(file):
    if (
        file.size is not None and file.size > MAX_SIZE
    ) or file.content_type not in FORMATS.values():
        raise HTTPException(422, "Разрешены JPG, PNG и WebP размером до 8 МБ")
    key = uuid4().hex
    if not in_db():
        config.media.mkdir(parents=True, exist_ok=True)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(file.file, formats=list(FORMATS)) as img:
                if (
                    FORMATS.get(img.format) != file.content_type
                    or img.width * img.height > 24000000
                    or min(img.size) < 100
                    or getattr(img, "is_animated", False)
                ):
                    raise ValueError("invalid dimensions or type")
                img.load()
                clean = ImageOps.exif_transpose(img).convert("RGB")
                clean.info.clear()
    except (
        OSError,
        ValueError,
        SyntaxError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise HTTPException(
            422, "Не удалось прочитать фотографию. Нужен снимок от 100 × 100 до 24 Мп."
        )
    try:
        files = []
        for small, side, quality in [(False, 2048, 85), (True, 680, 80)]:
            clean.thumbnail((side, side), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            clean.save(buf, format="WEBP", quality=quality, method=4)
            files.append((small, buf.getvalue()))
        _save(key, files)
    except Exception:
        remove([key])
        raise
    return key
