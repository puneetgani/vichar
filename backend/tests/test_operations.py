import logging
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError

from app.config import API_PREFIX, Settings
from app.db import SessionLocal
from app.main import app
from app.middleware import MAX_BODY_BYTES, MAX_UPLOAD_BODY_BYTES, safe_path
from app.models import User

PRODUCTION = {"environment": "production", "database_url": "x", "jwt_secret": "s" * 32}


def test_production_refuses_the_fixed_sign_in_code():
    with pytest.raises(ValidationError, match="DEV_OTP"):
        Settings(**PRODUCTION, dev_otp="123456", _env_file=None)
    assert Settings(**PRODUCTION, dev_otp="", _env_file=None).environment == "production"


def test_production_refuses_public_api_docs():
    with pytest.raises(ValidationError, match="ENABLE_DOCS"):
        Settings(**PRODUCTION, dev_otp="", enable_docs=True, _env_file=None)


def test_oversized_uploads_are_refused_before_sign_in_is_checked(client):
    size = str(MAX_UPLOAD_BODY_BYTES + 1)
    response = client.post("/pools/1/files", content=b"x", headers={"Content-Length": size})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_ordinary_requests_have_a_smaller_limit(client):
    size = str(MAX_BODY_BYTES + 1)
    response = client.post("/pools", content=b"x", headers={"Content-Length": size})
    assert response.status_code == 413


def test_a_body_with_no_declared_length_is_still_counted(client):
    def chunks():
        for _ in range(3):
            yield b"x" * MAX_BODY_BYTES

    assert client.post("/pools", content=chunks()).status_code == 413


def test_first_sign_ins_at_once_make_one_account(sign_in):
    def verify(_):
        base = f"http://testserver{API_PREFIX}"
        body = {"phone": "+919800000050", "code": "123456"}
        return TestClient(app, base_url=base).post("/auth/verify-otp", json=body).status_code

    with ThreadPoolExecutor(max_workers=6) as executor:
        statuses = list(executor.map(verify, range(6)))

    assert statuses == [200] * 6
    with SessionLocal() as db:
        count = db.scalar(select(func.count()).where(User.phone == "+919800000050"))
    assert count == 1


def test_database_timeouts_tell_the_app_to_try_again(client, sign_in, make_pool, monkeypatch):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)

    def timed_out(*_):
        raise OperationalError("query", {}, Exception("canceling statement due to lock timeout"))

    monkeypatch.setattr("app.routers.pools.member_count_of", timed_out)
    response = client.post(f"/pools/{pool['id']}/join", headers=ravi)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "busy"
    assert response.headers["retry-after"] == "5"
    assert "lock timeout" not in response.text


def test_ready_checks_the_database(monkeypatch):
    plain = TestClient(app)
    assert plain.get("/health").json() == {"status": "ok"}
    assert plain.get("/ready").json() == {"status": "ok"}

    def down(*_):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr("sqlalchemy.orm.Session.execute", down)
    assert plain.get("/ready").status_code == 503
    assert plain.get("/health").status_code == 200


def test_every_response_has_a_request_id(client):
    assert len(client.get("/no-such-route").headers["x-request-id"]) == 32
    supplied = client.get("/no-such-route", headers={"X-Request-ID": "trace-12345"})
    assert supplied.headers["x-request-id"] == "trace-12345"
    unsafe = client.get("/no-such-route", headers={"X-Request-ID": "bad id\tvalue"})
    assert unsafe.headers["x-request-id"] != "bad id\tvalue"


def test_links_that_act_as_keys_stay_out_of_request_logs(client, caplog):
    caplog.set_level(logging.INFO, logger="app.requests")
    client.get("/public/documents/secret-link-token")
    assert "secret-link-token" not in caplog.text
    assert "[hidden]" in caplog.text
    assert safe_path("/api/v1/public/files/abc.jpg") == "/api/v1/public/files/[hidden]"
