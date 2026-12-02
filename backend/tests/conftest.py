import os

TEST_DATABASE_URL = "postgresql+psycopg://vichar:vichar_dev@127.0.0.1:5432/vichar_test"
os.environ["VICHAR_DATABASE_URL"] = TEST_DATABASE_URL
os.environ["VICHAR_JWT_SECRET"] = "test-secret-" + "x" * 32
os.environ["VICHAR_DEV_OTP"] = "123456"
os.environ["VICHAR_RUN_NUDGER"] = "false"
os.environ["VICHAR_RUN_REPORT_WORKER"] = "false"
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["ANTHROPIC_FOUNDRY_API_KEY"] = ""
os.environ["ANTHROPIC_FOUNDRY_RESOURCE"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import API_PREFIX
from app.db import Base, engine
from app.main import app


@pytest.fixture(autouse=True)
def clean_database():
    assert engine.url.database == "vichar_test"
    Base.metadata.drop_all(engine)
    with engine.begin() as connection:
        connection.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    Base.metadata.create_all(engine)
    yield


@pytest.fixture
def client():
    return TestClient(app, base_url=f"http://testserver{API_PREFIX}")


@pytest.fixture
def sign_in(client):
    """Signs in a phone number and returns its auth headers."""

    def _sign_in(phone: str = "+919800000001", name: str = "Asha") -> dict[str, str]:
        response = client.post("/auth/verify-otp", json={"phone": phone, "code": "123456"})
        assert response.status_code == 200
        headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
        assert client.patch("/me", json={"name": name}, headers=headers).status_code == 200
        return headers

    return _sign_in


@pytest.fixture
def make_pool(client):
    def _make_pool(headers: dict[str, str], **overrides) -> dict:
        body = {"title": "Hyundai Creta SX", "category": "car", "city": "Mumbai", "target_size": 3}
        response = client.post("/pools", json=body | overrides, headers=headers)
        assert response.status_code == 201
        return response.json()

    return _make_pool
