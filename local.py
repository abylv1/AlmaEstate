"""Self-contained development launcher. Uses a real private PostgreSQL instance on loopback."""

import argparse
import json
import os
import secrets
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from contextlib import contextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile

import pgserver
import psycopg
from psycopg import sql

root = Path(__file__).resolve().parent
storage = root / ".local"
cluster = storage / "pgdata"
db_port = 55439
url = "http://127.0.0.1:8000"
bindir = Path(pgserver.__file__).resolve().parent / "pginstall" / "bin"


def ensure_postgres_timezones():
    """Restore the two TZif files omitted from pgserver's Windows wheel."""
    bundled = root / "runtime" / "zoneinfo"
    zones = bindir.parent / "share" / "postgresql" / "timezone"
    for name in ("UTC", "Asia/Almaty"):
        target = zones / name
        if target.is_file() and target.stat().st_size >= 44:
            with target.open("rb") as current:
                if current.read(4) == b"TZif":
                    continue
        data = (bundled / name).read_bytes()
        if len(data) < 44 or not data.startswith(b"TZif"):
            raise RuntimeError(f"Damaged time zone file: {bundled / name}")
        target.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
            pending = Path(temp.name)
            temp.write(data)
        try:
            pending.replace(target)
        finally:
            pending.unlink(missing_ok=True)
        print(f"PostgreSQL: restored {name}", flush=True)


def pg(name, *args, check=True, quiet=False):
    command = bindir / (name + (".exe" if os.name == "nt" else ""))
    return subprocess.run(
        [str(command), "-D", str(cluster), *map(str, args)],
        check=check,
        stdout=subprocess.DEVNULL if quiet else None,
        stderr=subprocess.DEVNULL if quiet else None,
    )


def credentials():
    storage.mkdir(exist_ok=True, mode=0o700)
    keyfile = storage / "credentials.json"
    if not keyfile.exists():
        if (cluster / "PG_VERSION").exists():
            raise RuntimeError(
                "Restore the original .local/credentials.json before starting PostgreSQL."
            )
        with keyfile.open("x", encoding="utf8") as f:
            if os.name != "nt":
                os.chmod(f.name, 0o600)
            json.dump({key: secrets.token_hex(32) for key in ["database", "app", "jwt"]}, f)
    return json.loads(keyfile.read_text(encoding="utf8"))


@contextmanager
def postgres():
    ensure_postgres_timezones()
    keys = credentials()
    if not (cluster / "PG_VERSION").exists():
        temporary = storage / "init.txt"
        try:
            temporary.write_text(keys["database"] + "\n", encoding="ascii")
            pg(
                "initdb",
                "-U",
                "local_owner",
                "-E",
                "UTF8",
                "--locale=C",
                "-A",
                "scram-sha-256",
                "--pwfile=" + str(temporary),
            )
        finally:
            temporary.unlink(missing_ok=True)
        with (cluster / "postgresql.conf").open("a", encoding="utf8") as file:
            file.write(
                f"\nlisten_addresses='127.0.0.1'\nport={db_port}\nunix_socket_directories=''\n"
            )
    own = pg("pg_ctl", "status", check=False, quiet=True).returncode != 0
    if own:
        pg("pg_ctl", "-w", "-l", storage / "postgres.log", "start")
    try:
        with psycopg.connect(
            host="127.0.0.1",
            port=db_port,
            dbname="postgres",
            user="local_owner",
            password=keys["database"],
            autocommit=True,
            connect_timeout=5,
        ) as db:
            if not db.execute("SELECT 1 FROM pg_roles WHERE rolname='almaapp'").fetchone():
                db.execute(
                    sql.SQL("CREATE ROLE almaapp LOGIN PASSWORD {}").format(
                        sql.Literal(keys["app"])
                    )
                )
            if not db.execute("SELECT 1 FROM pg_database WHERE datname='almaestate'").fetchone():
                db.execute("CREATE DATABASE almaestate OWNER almaapp")
        # Start-Public.cmd sets ALMA_PUBLIC_URL to the https tunnel address (for example ngrok).
        public = os.environ.get("ALMA_PUBLIC_URL", "").strip().rstrip("/")
        if public and not public.startswith("https://"):
            raise RuntimeError("ALMA_PUBLIC_URL must start with https://")
        os.environ.update(
            DATABASE_URL=f"postgresql+psycopg://almaapp:{keys['app']}@127.0.0.1:{db_port}/almaestate",
            JWT_SECRET=keys["jwt"],
            SECURE_COOKIE="true" if public else "false",
            MEDIA=str(root / "uploads"),
            PUBLIC_ORIGIN=public,
            DATA=str(root / "data"),
            WEB=str(root / "frontend" / "dist"),
        )
        yield
    finally:
        if own:
            pg("pg_ctl", "-w", "-m", "fast", "stop", check=False)


def browser():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(45):
        try:
            with opener.open(url + "/api/health", timeout=1) as r:
                if r.status == 200:
                    webbrowser.open(url)
                    return
        except OSError:
            time.sleep(0.5)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "action", choices=["run", "admin", "check", "test", "e2e"], nargs="?", default="run"
    )
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not (root / "frontend" / "dist" / "index.html").exists():
        raise SystemExit("Missing build. Run npm ci and npm run build in frontend.")
    os.chdir(root / "backend")
    sys.path.insert(0, str(root / "backend"))
    with postgres():
        from alembic import command
        from alembic.config import Config
        from app.database.session import engine
        from app.services.importer import import_csv

        try:
            command.upgrade(Config("alembic.ini"), "head")
            print("CSV:", import_csv(), flush=True)
            if args.action == "admin":
                from app.manage import create_admin

                create_admin()
            elif args.action == "test":
                subprocess.run([sys.executable, "-m", "pytest", "-q"], check=True)
            elif args.action == "e2e":
                # Playwright starts its own short-lived application with an isolated schema.
                env = dict(os.environ)
                env["PATH"] = str(Path(sys.executable).parent) + os.pathsep + env["PATH"]
                subprocess.run(
                    ["node", "node_modules/@playwright/test/cli.js", "test"],
                    cwd=root / "frontend",
                    env=env,
                    check=True,
                )
            elif args.action == "run":
                import uvicorn

                print(f"AlmaEstate: {url}  |  Stop with Ctrl+C", flush=True)
                if os.environ["PUBLIC_ORIGIN"]:
                    print(f"Public link: {os.environ['PUBLIC_ORIGIN']}", flush=True)
                if not args.no_browser:
                    threading.Thread(target=browser, daemon=True).start()
                uvicorn.run("app.main:app", host="127.0.0.1", port=8000, proxy_headers=False)
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
