from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")
    database_url: str | None = None
    postgres_password: SecretStr | None = None
    jwt_secret: SecretStr = Field(min_length=40)
    secure_cookie: bool = True
    session_hours: int = Field(default=12, ge=1, le=168)
    media: Path = ROOT / "uploads"
    data: Path = ROOT / "data"
    web: Path = ROOT / "frontend" / "dist"
    public_origin: str | None = None
    # "disk" keeps photos in the uploads folder; "database" keeps them in PostgreSQL,
    # so they survive restarts on free hosting such as Render (which wipes its disk).
    media_storage: Literal["disk", "database"] = "disk"
    # true behind Netlify/Render: take the visitor's IP for rate limits from proxy headers.
    proxy_client_ip: bool = False
    # Date the CSV archive was exported from its source (YYYY-MM-DD). Unknown when empty.
    data_export_date: str | None = None
    # Points of interest within 1 km of a flat: "overpass" asks the public OpenStreetMap
    # Overpass API once per location and caches the answer; "off" hides the section.
    nearby_source: Literal["overpass", "off"] = "overpass"
    # Tried in order until one answers; public Overpass servers are often at capacity.
    overpass_url: str = (
        "https://overpass-api.de/api/interpreter,"
        "https://overpass.private.coffee/api/interpreter,"
        "https://overpass.kumi.systems/api/interpreter"
    )

    def db_url(self):
        from sqlalchemy.engine import URL

        if self.database_url:
            url = self.database_url.strip()
            # Render/Neon give postgres:// or postgresql:// — SQLAlchemy needs the psycopg driver.
            for prefix in ("postgres://", "postgresql://"):
                if url.startswith(prefix):
                    return "postgresql+psycopg://" + url[len(prefix) :]
            return url
        if not self.postgres_password:
            raise ValueError("Set POSTGRES_PASSWORD or DATABASE_URL")
        return URL.create(
            "postgresql+psycopg",
            username="almaestate",
            password=self.postgres_password.get_secret_value(),
            host="db",
            database="almaestate",
        )


config = Config()
