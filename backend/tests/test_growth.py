import pytest
from sqlalchemy import select

from app import quote_ai
from app.db import SessionLocal
from app.models import Pool, SellerProfile, SellerStatus

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64
PDF = b"%PDF-1.7\n" + b"0" * 64
QUOTE = {
    "category": "two_wheeler",
    "item": "Honda Activa 6G",
    "city": "Hubli",
    "amount_rupees": 92000,
    "kind": "quote",
}


def full_pool(client, sign_in, make_pool, **overrides):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2, **overrides)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    return pool, asha, ravi


def verified_seller(client, sign_in, city="Mumbai", categories=("car",)):
    seller = sign_in("+919800000009", "Dealer")
    body = {"business_name": "Sample Motors", "city": city, "categories": list(categories)}
    assert client.put("/sellers/me", json=body, headers=seller).status_code == 200
    with SessionLocal() as db:
        db.scalar(select(SellerProfile)).status = SellerStatus.verified
        db.commit()
    return seller


def test_new_categories_work_for_pools(client, sign_in, make_pool):
    asha = sign_in()
    for category in ("two_wheeler", "solar", "farm"):
        assert make_pool(asha, category=category)["category"] == category


def test_join_page_previews_the_pool_for_whatsapp(client, sign_in, make_pool):
    pool = make_pool(sign_in(), title="Tata Nexon EV")
    page = client.get(f"http://testserver/p/{pool['share_code']}")
    assert page.status_code == 200
    assert 'property="og:title" content="Join Tata Nexon EV on Toli"' in page.text
    assert "1 of 3 buyers in Mumbai" in page.text
    assert "default-src 'none'" in page.headers["content-security-policy"]


def test_join_page_never_shows_a_phone_number(client, sign_in, make_pool):
    pool, _, _ = full_pool(client, sign_in, make_pool)
    page = client.get(f"http://testserver/p/{pool['share_code']}")
    assert "9800000001" not in page.text
    assert "9800000002" not in page.text


def test_join_page_escapes_what_people_type(client, sign_in, make_pool):
    title = '<script>alert(1)</script>"><img src=x>'
    pool = make_pool(sign_in(), title=title, city="<b>Pune</b>")
    page = client.get(f"http://testserver/p/{pool['share_code']}")
    assert "<script>alert(1)" not in page.text
    assert "<b>Pune</b>" not in page.text
    assert "&lt;script&gt;" in page.text


def test_unknown_and_closed_links_are_handled(client, sign_in, make_pool):
    assert client.get("http://testserver/p/missing").status_code == 404
    asha = sign_in()
    pool = make_pool(asha)
    client.post(f"/pools/{pool['id']}/close", headers=asha)
    page = client.get(f"http://testserver/p/{pool['share_code']}")
    assert "closed" in page.text
    assert "phoneForm" not in page.text.split("<script")[0]


def test_shared_prices_never_reveal_who_shared_them(client, sign_in):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    client.post("/quotes", json=QUOTE, headers=asha)
    listed = client.get("/quotes", params={"city": "hubli"}, headers=ravi)
    item = listed.json()["items"][0]
    assert "user_id" not in item
    assert "Asha" not in listed.text
    assert item["mine"] is False
    assert client.get("/quotes", headers=asha).json()["items"][0]["mine"] is True


def test_price_summary_uses_the_filter(client, sign_in):
    asha = sign_in()
    for amount in (90000, 95000, 100000):
        client.post("/quotes", json=QUOTE | {"amount_rupees": amount}, headers=asha)
    client.post("/quotes", json=QUOTE | {"city": "Pune", "amount_rupees": 5}, headers=asha)
    summary = client.get("/quotes", params={"city": "Hubli"}, headers=asha).json()["summary"]
    assert summary == {
        "count": 3,
        "lowest_rupees": 90000,
        "median_rupees": 95000,
        "highest_rupees": 100000,
    }


def test_only_the_sharer_can_remove_a_price(client, sign_in):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    quote = client.post("/quotes", json=QUOTE, headers=asha).json()
    assert client.delete(f"/quotes/{quote['id']}", headers=ravi).status_code == 404
    assert client.delete(f"/quotes/{quote['id']}", headers=asha).status_code == 204


def test_prices_can_only_be_tied_to_your_own_pools(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    ravi = sign_in("+919800000002", "Ravi")
    response = client.post("/quotes", json=QUOTE | {"pool_id": pool["id"]}, headers=ravi)
    assert response.status_code == 403


def checked_quote():
    return quote_ai.CheckedQuote(
        unexplained_rupees=None,
        readable=True,
        item="Scooter",
        seller_name=None,
        total_rupees=95000,
        summary="Mostly clear.",
        charges=[
            quote_ai.QuoteCharge(
                label="Handling",
                amount_rupees=2000,
                explanation="A dealer fee.",
                flag="ask",
                reason="Ask what it covers.",
            )
        ],
        questions=["Is the handling charge optional?"],
    )


def test_quote_files_are_read_but_not_stored(client, sign_in, monkeypatch, tmp_path):
    from app.config import settings

    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    seen = {}

    def check(data, media_type, category):
        seen.update(data=data, media_type=media_type, category=category)
        return checked_quote()

    monkeypatch.setattr(quote_ai, "check_quote", check)
    asha = sign_in()
    response = client.post(
        "/quotes/check",
        data={"category": "two_wheeler"},
        files={"file": ("quote.pdf", PDF, "application/pdf")},
        headers=asha,
    )
    assert response.status_code == 200
    assert response.json()["charges"][0]["flag"] == "ask"
    assert seen == {"data": PDF, "media_type": "application/pdf", "category": "two_wheeler"}
    assert list(tmp_path.iterdir()) == []


def test_quote_check_refuses_other_files_and_needs_ai(client, sign_in):
    asha = sign_in()
    bad = client.post("/quotes/check", files={"file": ("a.jpg", b"<html>", "image/jpeg")}, headers=asha)
    assert bad.status_code == 415
    good = client.post("/quotes/check", files={"file": ("a.jpg", JPEG, "image/jpeg")}, headers=asha)
    assert good.status_code == 503
    assert good.json()["error"]["message"].startswith("Toli AI can't")


def test_quote_checks_are_limited_per_person(client, sign_in, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "quote_checks_per_day", 1)
    monkeypatch.setattr(quote_ai, "check_quote", lambda *_: checked_quote())
    asha = sign_in()
    files = {"file": ("a.jpg", JPEG, "image/jpeg")}
    assert client.post("/quotes/check", files=files, headers=asha).status_code == 200
    assert client.post("/quotes/check", files=files, headers=asha).status_code == 429


def test_coach_only_sees_the_prices_that_were_shared(client, sign_in, make_pool, monkeypatch):
    seen = {}

    def advise(details, known, notes):
        seen.update(details=details, known=known)
        return quote_ai.CoachAdvice(summary="s", next_steps=["a"], mention=[], script="hello")

    monkeypatch.setattr(quote_ai, "coach", advise)
    asha = sign_in()
    client.post("/quotes", json=QUOTE, headers=asha)
    client.post("/quotes", json=QUOTE | {"city": "Pune", "amount_rupees": 1}, headers=asha)
    body = {"category": "two_wheeler", "item": "Activa", "city": "Hubli", "offer_rupees": 96000}
    assert client.post("/quotes/coach", json=body, headers=asha).status_code == 200
    assert len(seen["known"]) == 1
    assert "92000" in seen["known"][0]
    assert "96000" in seen["details"]


def test_a_final_price_joins_the_record_once(client, sign_in, make_pool):
    pool, asha, ravi = full_pool(client, sign_in, make_pool)
    url = f"/pools/{pool['id']}/outcomes/mine"
    body = {"bought": True, "final_price_rupees": 1500000, "saved_rupees": 40000}
    assert client.put(url, json=body, headers=ravi).json() == {
        "reported": 1,
        "bought": 1,
        "total_saved_rupees": 40000,
        "mine": True,
    }
    client.put(url, json=body | {"saved_rupees": 50000}, headers=ravi)
    items = client.get("/quotes", headers=asha).json()["items"]
    assert [item["kind"] for item in items] == ["final"]


def test_outcomes_need_a_filled_pool_and_a_member(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    url = f"/pools/{pool['id']}/outcomes/mine"
    assert client.put(url, json={"bought": True}, headers=asha).status_code == 409
    stranger = sign_in("+919800000005", "Sam")
    assert client.put(url, json={"bought": True}, headers=stranger).status_code == 403


def test_completed_pools_show_on_members(client, sign_in, make_pool):
    pool, asha, ravi = full_pool(client, sign_in, make_pool)
    client.put(f"/pools/{pool['id']}/outcomes/mine", json={"bought": True}, headers=ravi)
    members = client.get(f"/pools/{pool['id']}/members", headers=asha).json()
    assert {member["name"]: member["completed_pools"] for member in members} == {"Asha": 0, "Ravi": 1}


def test_a_seller_stays_unverified_until_reviewed(client, sign_in, make_pool):
    pool, _, _ = full_pool(client, sign_in, make_pool)
    seller = sign_in("+919800000009", "Dealer")
    body = {"business_name": "Sample", "city": "Mumbai", "categories": ["car"]}
    assert client.put("/sellers/me", json=body, headers=seller).json()["status"] == "pending"
    assert client.get("/sellers/inbox", headers=seller).status_code == 403
    offer = {"amount_rupees": 1400000}
    assert client.put(f"/pools/{pool['id']}/offers/mine", json=offer, headers=seller).status_code == 403


def test_changing_a_profile_needs_a_new_review(client, sign_in):
    seller = verified_seller(client, sign_in)
    body = {"business_name": "Other Name", "city": "Mumbai", "categories": ["car"]}
    assert client.put("/sellers/me", json=body, headers=seller).json()["status"] == "pending"


def test_sellers_see_matching_pools_without_buyer_details(client, sign_in, make_pool):
    pool, _, _ = full_pool(client, sign_in, make_pool)
    seller = verified_seller(client, sign_in)
    inbox = client.get("/sellers/inbox", headers=seller)
    assert [item["pool_id"] for item in inbox.json()] == [pool["id"]]
    assert "Asha" not in inbox.text
    assert "Ravi" not in inbox.text
    assert "98000" not in inbox.text
    assert client.get(f"/pools/{pool['id']}/members", headers=seller).status_code == 403
    assert client.get(f"/pools/{pool['id']}/messages", headers=seller).status_code == 403
    assert client.get(f"/pools/{pool['id']}/offers", headers=seller).status_code == 403


def test_sellers_only_get_their_city_and_category(client, sign_in, make_pool):
    pool, _, _ = full_pool(client, sign_in, make_pool)
    seller = verified_seller(client, sign_in, city="Pune")
    assert client.get("/sellers/inbox", headers=seller).json() == []
    offer = {"amount_rupees": 1400000}
    assert client.put(f"/pools/{pool['id']}/offers/mine", json=offer, headers=seller).status_code == 409


def test_an_offer_reaches_the_group_and_can_be_updated(client, sign_in, make_pool):
    pool, asha, _ = full_pool(client, sign_in, make_pool)
    seller = verified_seller(client, sign_in)
    url = f"/pools/{pool['id']}/offers/mine"
    client.put(url, json={"amount_rupees": 1400000, "terms": "Delivery in 3 weeks"}, headers=seller)
    client.put(url, json={"amount_rupees": 1350000, "terms": "Delivery in 3 weeks"}, headers=seller)
    offers = client.get(f"/pools/{pool['id']}/offers", headers=asha).json()
    assert [offer["amount_rupees"] for offer in offers] == [1350000]
    last = client.get(f"/pools/{pool['id']}/messages", headers=asha).json()[-1]
    assert last["kind"] == "offer"
    assert "verified seller" in last["body"]


def test_no_seller_or_price_table_keeps_a_pool_alive(client, sign_in, make_pool):
    pool, asha, ravi = full_pool(client, sign_in, make_pool)
    client.post("/quotes", json=QUOTE | {"pool_id": pool["id"]}, headers=ravi)
    assert client.delete(f"/pools/{pool['id']}", headers=asha).status_code == 204
    with SessionLocal() as db:
        assert db.get(Pool, pool["id"]) is None
    assert client.get("/quotes", headers=ravi).json()["summary"]["count"] == 1


@pytest.mark.parametrize("amount", [0, -5])
def test_prices_must_be_positive(client, sign_in, amount):
    asha = sign_in()
    assert client.post("/quotes", json=QUOTE | {"amount_rupees": amount}, headers=asha).status_code == 422


def charge(amount):
    return quote_ai.QuoteCharge(label="Fee", amount_rupees=amount, explanation="", flag="fine", reason=None)


def quote_with(total, amounts):
    return quote_ai.QuoteCheck(
        readable=True,
        item=None,
        seller_name=None,
        total_rupees=total,
        summary="",
        charges=[charge(amount) for amount in amounts],
        questions=[],
    )


def test_a_total_that_doesnt_add_up_is_caught_in_code():
    assert quote_ai.unexplained_amount(quote_with(110500, [84000, 25900])) == 600
    assert quote_ai.unexplained_amount(quote_with(100, [40, 60])) == 0


def test_the_sum_is_only_checked_when_every_amount_is_known():
    assert quote_ai.unexplained_amount(quote_with(100, [40, None])) is None
    assert quote_ai.unexplained_amount(quote_with(None, [40])) is None
    assert quote_ai.unexplained_amount(quote_with(100, [])) is None
