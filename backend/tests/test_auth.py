from app.config import settings


def test_wrong_code_is_rejected(client):
    response = client.post("/auth/verify-otp", json={"phone": "+919800000001", "code": "000000"})
    assert response.status_code == 401


def test_invalid_phone_is_rejected(client):
    assert client.post("/auth/request-otp", json={"phone": "98000"}).status_code == 422


def test_sign_in_is_refused_without_a_configured_code(client, monkeypatch):
    monkeypatch.setattr(settings, "dev_otp", "")
    phone = "+919800000001"
    assert client.post("/auth/request-otp", json={"phone": phone}).status_code == 503
    assert client.post("/auth/verify-otp", json={"phone": phone, "code": "1234"}).status_code == 503


def test_same_phone_signs_in_to_same_account(client, sign_in):
    first = client.get("/me", headers=sign_in()).json()
    second = client.get("/me", headers=sign_in()).json()
    assert first["id"] == second["id"]
    assert first["name"] == "Asha"


def test_requests_without_a_valid_token_are_rejected(client):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401
