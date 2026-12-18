import argparse
import os
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy import select

from app.core.security import hasher
from app.database.session import SessionLocal
from app.models import User
from app.schemas import Credentials
from app.services.importer import import_csv


def create_admin():
    try:
        data = Credentials(
            email=input("Admin email: ").strip(), password=getpass("Password (10-128 characters): ")
        )
    except ValidationError:
        raise SystemExit("Invalid email or password length")
    if data.password != getpass("Confirm password: "):
        raise SystemExit("Passwords differ")
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).where(User.email == data.email.lower())):
            raise SystemExit("Email already registered. Use a new admin email.")
        db.add(
            User(
                email=data.email.lower(),
                name="Администратор",
                role="admin",
                password_hash=hasher.hash(data.password),
            )
        )
    print("Admin created.")


def ensure_admin():
    """Create the first admin from ADMIN_EMAIL/ADMIN_PASSWORD on hosts without a console."""
    email = os.environ.get("ADMIN_EMAIL", "").strip()
    password = os.environ.get("ADMIN_PASSWORD", "")
    if not email or not password:
        print("ADMIN_EMAIL/ADMIN_PASSWORD not set, admin bootstrap skipped.")
        return
    try:
        data = Credentials(email=email, password=password)
    except ValidationError:
        print("ADMIN_EMAIL or ADMIN_PASSWORD invalid (password 10-128 chars), skipped.")
        return
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).where(User.email == data.email.lower())):
            print("Admin already exists.")
            return
        db.add(
            User(
                email=data.email.lower(),
                name="Администратор",
                role="admin",
                password_hash=hasher.hash(data.password),
            )
        )
    print("Admin created from environment.")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("action", choices=["create-admin", "import", "ensure-admin"])
    action = p.parse_args().action
    if action == "import":
        print(import_csv())
    elif action == "ensure-admin":
        ensure_admin()
    else:
        create_admin()
