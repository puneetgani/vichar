from app import nudger
from app.models import RateEvent
from sqlalchemy import select
from datetime import timedelta

from app.db import SessionLocal, utcnow
from app.nudger import run_nudges


def run_at(hours_from_now: float) -> int:
    with SessionLocal() as db:
        return run_nudges(db, utcnow() + timedelta(hours=hours_from_now))


def test_recent_activity_is_left_alone(sign_in, make_pool):
    make_pool(sign_in())
    assert run_at(1) == 0


def test_idle_pool_with_human_last_message_is_nudged(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"
    client.post(url, json={"body": "Anyone there?"}, headers=headers)

    assert run_at(25) == 1

    last = client.get(url, headers=headers).json()[-1]
    assert last["is_ai"] is True
    assert "2 buyers away" in last["body"]


def test_ai_waits_longer_after_speaking_last(sign_in, make_pool):
    make_pool(sign_in())
    assert run_at(25) == 0
    assert run_at(73) == 1


def test_ready_pool_nudges_about_sellers(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers, target_size=2)
    client.post(f"/pools/{pool['id']}/join", headers=sign_in("+919800000002", "Ravi"))

    assert run_at(73) == 1

    last = client.get(f"/pools/{pool['id']}/messages", headers=headers).json()[-1]
    assert "contacted a seller" in last["body"]


def test_closed_pools_are_not_nudged(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    client.post(f"/pools/{pool['id']}/close", headers=headers)
    assert run_at(1000) == 0


def test_two_workers_cannot_both_send_a_nudge(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    later = utcnow() + timedelta(days=30)
    with SessionLocal() as first, SessionLocal() as second:
        assert nudger.claim(pool["id"], later, first) is True
        assert nudger.claim(pool["id"], later, second) is False


def test_expired_rate_events_are_removed_and_recent_ones_stay(client, sign_in):
    with SessionLocal() as db:
        db.add(RateEvent(key="old", created_at=utcnow() - timedelta(days=3)))
        db.add(RateEvent(key="recent", created_at=utcnow() - timedelta(hours=23)))
        db.commit()
        assert nudger.remove_expired_rate_events(db) == 1
        assert db.scalars(select(RateEvent.key)).all() == ["recent"]
