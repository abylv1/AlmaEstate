from contextlib import contextmanager
from uuid import uuid4

import pytest
from app.database.session import SessionLocal
from app.main import app
from app.models import Rate
from fastapi.testclient import TestClient
from sqlalchemy import delete

from tests.isolated import isolated_schema


@pytest.fixture(scope="session", autouse=True)
def isolated(tmp_path_factory):
    with isolated_schema(tmp_path_factory.mktemp("media"), "Test password 000!") as results:
        yield results


@pytest.fixture(autouse=True)
def clean_limits(isolated):
    with SessionLocal.begin() as db:
        db.execute(delete(Rate))


@pytest.fixture
def client():
    with TestClient(app, base_url="https://testserver", headers={"X-Alma": "1"}) as c:
        yield c


@pytest.fixture
def accounts():
    @contextmanager
    def sign(role="buyer"):
        email = uuid4().hex + "@example.org"
        with TestClient(app, base_url="https://testserver", headers={"X-Alma": "1"}) as c:
            password = "Test password 000!"
            if role == "admin":
                res = c.post(
                    "/api/auth/login", json={"email": "admin@example.org", "password": password}
                )
            else:
                res = c.post(
                    "/api/auth/register",
                    json={"email": email, "password": password, "name": "QA " + role, "role": role},
                )
            assert res.is_success, res.text
            yield c

    return sign
