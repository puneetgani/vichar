import jwt
import pytest

from app import reports, research
from app.config import settings
from app.main import app

GOOD = {"phone": "+919800000001", "code": "123456"}
BAD = {"phone": "+919800000001", "code": "000000"}


def test_otp_guessing_locks_the_phone_even_for_the_right_code(client, monkeypatch):
    monkeypatch.setattr(settings, "otp_failures_per_phone", 3)
    for _ in range(3):
        assert client.post("/auth/verify-otp", json=BAD).status_code == 401
    locked = client.post("/auth/verify-otp", json=GOOD)
    assert locked.status_code == 429
    assert locked.json()["error"]["code"] == "rate_limited"
    assert locked.headers["retry-after"] == "900"
    # Another phone isn't affected.
    other = {"phone": "+919800000002", "code": "123456"}
    assert client.post("/auth/verify-otp", json=other).status_code == 200


def test_otp_guessing_across_phones_is_limited_by_address(client, monkeypatch):
    monkeypatch.setattr(settings, "otp_failures_per_ip", 2)
    for ending in "12":
        wrong = {"phone": f"+91980000000{ending}", "code": "000000"}
        assert client.post("/auth/verify-otp", json=wrong).status_code == 401
    wrong = {"phone": "+919800000003", "code": "000000"}
    assert client.post("/auth/verify-otp", json=wrong).status_code == 429


def test_a_correct_code_clears_earlier_mistakes(client, monkeypatch):
    monkeypatch.setattr(settings, "otp_failures_per_phone", 2)
    client.post("/auth/verify-otp", json=BAD)
    assert client.post("/auth/verify-otp", json=GOOD).status_code == 200
    assert client.post("/auth/verify-otp", json=BAD).status_code == 401
    assert client.post("/auth/verify-otp", json=BAD).status_code == 401


def test_code_requests_are_limited(client, monkeypatch):
    monkeypatch.setattr(settings, "otp_requests_per_phone", 2)
    for _ in range(2):
        assert client.post("/auth/request-otp", json={"phone": GOOD["phone"]}).status_code == 202
    assert client.post("/auth/request-otp", json={"phone": GOOD["phone"]}).status_code == 429


def test_pool_creation_is_limited_per_person(client, sign_in, make_pool, monkeypatch):
    monkeypatch.setattr(settings, "pools_per_day", 1)
    asha = sign_in()
    make_pool(asha)
    body = {"title": "Second pool", "category": "car", "city": "Pune", "target_size": 3}
    assert client.post("/pools", json=body, headers=asha).status_code == 429
    ravi = sign_in("+919800000002", "Ravi")
    assert client.post("/pools", json=body, headers=ravi).status_code == 201


def test_reports_are_limited_per_person(client, sign_in, make_pool, monkeypatch):
    monkeypatch.setattr(settings, "reports_per_day", 1)
    monkeypatch.setattr(settings, "pools_per_day", 5)
    monkeypatch.setattr(reports, "research_available", lambda: True)
    monkeypatch.setattr(research, "run", lambda *_: ("", []))
    asha = sign_in()
    first, second = make_pool(asha), make_pool(asha)
    assert client.post(f"/pools/{first['id']}/reports", headers=asha).status_code == 202
    assert client.post(f"/pools/{second['id']}/reports", headers=asha).status_code == 429


def test_a_filled_pool_skips_research_past_the_creators_limit(client, sign_in, make_pool, monkeypatch):
    monkeypatch.setattr(settings, "reports_per_day", 0)
    monkeypatch.setattr(reports, "research_available", lambda: True)
    monkeypatch.setattr(research, "run", lambda *_: pytest.fail("research should not run"))
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2)
    assert client.post(f"/pools/{pool['id']}/join", headers=ravi).json()["status"] == "ready"


def test_ai_mentions_are_limited_but_chat_is_not(client, sign_in, make_pool, monkeypatch):
    monkeypatch.setattr(settings, "ai_mentions_per_hour", 1)
    asha = sign_in()
    url = f"/pools/{make_pool(asha)['id']}/messages"
    assert client.post(url, json={"body": "@ai hello"}, headers=asha).status_code == 201
    assert client.post(url, json={"body": "@ai again"}, headers=asha).status_code == 429
    assert client.post(url, json={"body": "plain message"}, headers=asha).status_code == 201


def test_upload_count_and_volume_are_limited(client, sign_in, make_pool, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    jpeg = b"\xff\xd8\xff\xe0" + b"0" * (1024 * 1024)
    asha = sign_in()
    pool = make_pool(asha)

    def send():
        return client.post(
            f"/pools/{pool['id']}/files",
            data={"kind": "photo"},
            files={"file": ("a.jpg", jpeg, "image/jpeg")},
            headers=asha,
        )

    monkeypatch.setattr(settings, "upload_mb_per_day", 1)
    assert send().status_code == 429
    monkeypatch.setattr(settings, "upload_mb_per_day", 300)
    monkeypatch.setattr(settings, "uploads_per_day", 1)
    assert send().status_code == 201
    assert send().status_code == 429


def test_logging_out_everywhere_ends_every_session(client, sign_in):
    asha = sign_in()
    assert client.get("/me", headers=asha).status_code == 200
    assert client.post("/auth/logout-all", headers=asha).status_code == 204
    refused = client.get("/me", headers=asha)
    assert refused.status_code == 401
    assert refused.json()["error"]["code"] == "unauthorized"
    assert client.get("/me", headers=sign_in()).status_code == 200


def test_tokens_from_before_versions_keep_working(client, sign_in):
    asha = sign_in()
    claims = jwt.decode(asha["Authorization"].split()[1], settings.jwt_secret, algorithms=["HS256"])
    del claims["ver"]
    old = jwt.encode(claims, settings.jwt_secret, algorithm="HS256")
    assert client.get("/me", headers={"Authorization": f"Bearer {old}"}).status_code == 200


def test_errors_share_one_shape_and_never_echo_input(client):
    wrong = client.post("/auth/verify-otp", json={"phone": "secret-value"})
    assert wrong.status_code == 422
    error = wrong.json()["error"]
    assert error["code"] == "validation_error"
    assert {item["field"] for item in error["details"]} == {"phone", "code"}
    assert "secret-value" not in wrong.text

    missing = client.get("/no-such-route")
    assert missing.json() == {"error": {"code": "not_found", "message": "Not Found"}}


def test_new_resources_return_their_location(client, sign_in, make_pool):
    asha = sign_in()
    body = {"title": "New pool", "category": "car", "city": "Pune", "target_size": 3}
    created = client.post("/pools", json=body, headers=asha)
    assert created.headers["location"] == f"/api/v1/pools/{created.json()['id']}"


def test_lists_are_paged(client, sign_in, make_pool):
    asha = sign_in()
    make_pool(asha)
    make_pool(asha)
    assert len(client.get("/chats", params={"limit": 1}, headers=asha).json()) == 1
    assert client.get("/chats", params={"limit": 1000}, headers=asha).status_code == 422


def test_api_map_is_hidden_by_default():
    assert app.docs_url is None
    assert app.openapi_url is None
