from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.config import API_PREFIX
from app.main import app


def test_creating_a_pool_adds_the_poster_and_a_welcome(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)

    assert pool["member_count"] == 1
    assert pool["joined"] is True
    assert pool["status"] == "open"
    assert pool["creator_name"] == "Asha"
    messages = client.get(f"/pools/{pool['id']}/messages", headers=headers).json()
    assert [m["is_ai"] for m in messages] == [True]


def test_pool_validation(client, sign_in):
    response = client.post(
        "/pools",
        json={"title": "Creta", "category": "car", "city": "Mumbai", "target_size": 1},
        headers=sign_in(),
    )
    assert response.status_code == 422


def test_joining_is_idempotent(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    other = sign_in("+919800000002", "Ravi")

    client.post(f"/pools/{pool['id']}/join", headers=other)
    joined = client.post(f"/pools/{pool['id']}/join", headers=other).json()

    assert joined["member_count"] == 2
    assert joined["joined"] is True


def test_reaching_the_target_marks_the_pool_ready_once(client, sign_in, make_pool):
    poster = sign_in()
    pool = make_pool(poster, target_size=2)

    ready = client.post(f"/pools/{pool['id']}/join", headers=sign_in("+919800000002", "Ravi")).json()
    client.post(f"/pools/{pool['id']}/join", headers=sign_in("+919800000003", "Meena"))

    assert ready["status"] == "ready"
    messages = client.get(f"/pools/{pool['id']}/messages", headers=poster).json()
    assert sum(m["kind"] == "ready" for m in messages) == 1


def test_concurrent_joins_announce_ready_exactly_once(client, sign_in, make_pool):
    poster = sign_in()
    pool = make_pool(poster, target_size=3)
    joiners = [sign_in(f"+91980000001{i}", f"Buyer {i}") for i in range(6)]

    def join(headers):
        return TestClient(app, base_url=f"http://testserver{API_PREFIX}").post(f"/pools/{pool['id']}/join", headers=headers).status_code

    with ThreadPoolExecutor(max_workers=6) as executor:
        statuses = list(executor.map(join, joiners))

    assert statuses == [200] * 6
    assert client.get(f"/pools/{pool['id']}", headers=poster).json()["member_count"] == 7
    messages = client.get(f"/pools/{pool['id']}/messages", headers=poster).json()
    assert sum(m["kind"] == "ready" for m in messages) == 1


def test_leaving_below_target_reopens_the_pool(client, sign_in, make_pool):
    pool = make_pool(sign_in(), target_size=2)
    other = sign_in("+919800000002", "Ravi")
    client.post(f"/pools/{pool['id']}/join", headers=other)

    left = client.post(f"/pools/{pool['id']}/leave", headers=other).json()

    assert left["status"] == "open"
    assert left["member_count"] == 1
    assert left["joined"] is False


def test_poster_cannot_leave(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    assert client.post(f"/pools/{pool['id']}/leave", headers=headers).status_code == 409


def test_only_the_poster_can_close(client, sign_in, make_pool):
    poster = sign_in()
    pool = make_pool(poster)
    other = sign_in("+919800000002", "Ravi")

    assert client.post(f"/pools/{pool['id']}/close", headers=other).status_code == 403
    assert client.post(f"/pools/{pool['id']}/close", headers=poster).json()["status"] == "closed"
    assert client.post(f"/pools/{pool['id']}/join", headers=other).status_code == 409


def test_cannot_join_after_the_deadline(client, sign_in, make_pool):
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    pool = make_pool(sign_in(), deadline=past)
    other = sign_in("+919800000002", "Ravi")
    assert client.post(f"/pools/{pool['id']}/join", headers=other).status_code == 409


def test_list_filters_and_hides_closed_pools(client, sign_in, make_pool):
    poster = sign_in()
    car = make_pool(poster)
    flat = make_pool(poster, title="3BHK in Green Society", category="flat", city="Pune")
    closed = make_pool(poster, title="Closed pool")
    client.post(f"/pools/{closed['id']}/close", headers=poster)

    ids = lambda **params: [p["id"] for p in client.get("/pools", params=params, headers=poster).json()]

    assert ids() == [flat["id"], car["id"]]
    assert ids(category="flat") == [flat["id"]]
    assert ids(city="mumbai") == [car["id"]]
    assert ids(mine=True) == [closed["id"], flat["id"], car["id"]]


def test_list_reports_membership_per_viewer(client, sign_in, make_pool):
    make_pool(sign_in())
    other = sign_in("+919800000002", "Ravi")
    assert client.get("/pools", headers=other).json()[0]["joined"] is False


def test_preview_needs_no_sign_in_and_hides_personal_details(client, sign_in, make_pool):
    pool = make_pool(sign_in())

    preview = client.get(f"/public/pools/{pool['share_code']}")

    assert preview.status_code == 200
    assert preview.json()["member_count"] == 1
    assert "creator_id" not in preview.json()
    assert client.get("/public/pools/nope").status_code == 404
