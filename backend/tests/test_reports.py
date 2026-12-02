from datetime import timedelta
from types import SimpleNamespace

import pytest

from sqlalchemy import select

from app import reports, research
from app.db import SessionLocal, utcnow
from app.models import ReportStatus, SellerReport

GOOD = "https://www.justdial.com/pune/baner-motors"
OTHER = "https://www.cardekho.com/dealers/baner-motors"


def rating(**overrides) -> research.Rating:
    values = {
        "platform": "JustDial",
        "value": 4.2,
        "scale": 5,
        "review_count": 310,
        "same_location": True,
        "source_url": GOOD,
    }
    return research.Rating(**(values | overrides))


def price(**overrides) -> research.Price:
    values = {
        "item": "Nexon EV",
        "amount": "₹14.5 lakh",
        "note": None,
        "scope": "seller",
        "same_product": True,
        "source_url": OTHER,
    }
    return research.Price(**(values | overrides))


def point(**overrides) -> research.ReviewPoint:
    values = {
        "point": "Reviewers say delivery was quick",
        "about_seller": True,
        "same_location": True,
        "seller_site": False,
        "source_url": GOOD,
    }
    return research.ReviewPoint(**(values | overrides))


def profile(**overrides) -> research.SellerProfile:
    values = {
        "name": "Baner Motors",
        "kind": "Dealer",
        "area": "Baner",
        "website": None,
        "ratings": [
            rating()
        ],
        "prices": [price()],
        "praise": [point()],
        "complaints": [],
    }
    return research.SellerProfile(**(values | overrides))


@pytest.fixture
def fake_ai(monkeypatch):
    monkeypatch.setattr(reports, "research_available", lambda: True)
    monkeypatch.setattr(research, "web_search", lambda prompt, city: ("notes", {GOOD, OTHER}))
    monkeypatch.setattr(research, "write_text", lambda prompt: "Baner Motors lists a price.")

    def extract(notes, urls, schema):
        if schema is research.SellerLeads:
            lead = research.SellerLead(name="Baner Motors", area="Baner", website=None)
            return research.SellerLeads(sellers=[lead])
        return profile()

    monkeypatch.setattr(research, "extract", extract)


def test_claims_without_a_retrieved_source_are_dropped():
    invented = "https://made-up.example/price"
    kept = research.keep_sourced(
        profile(prices=[price(source_url=invented)]),
        {GOOD},
    )
    assert kept["prices"] == []
    assert len(kept["ratings"]) == 1


def test_a_seller_with_no_sourced_claims_is_dropped():
    assert research.keep_sourced(profile(), {"https://elsewhere.example/page"}) is None


def test_placeholder_ratings_and_other_branches_are_dropped():
    kept = research.keep_sourced(
        profile(
            ratings=[
                rating(value=0.0, review_count=0),
                rating(review_count=0),
                rating(same_location=False),
                rating(value=4.4),
            ]
        ),
        {GOOD, OTHER},
    )
    assert [item["value"] for item in kept["ratings"]] == [4.4]


def test_other_products_and_product_complaints_are_dropped():
    kept = research.keep_sourced(
        profile(
            prices=[price(same_product=False), price(scope="market")],
            complaints=[point(about_seller=False), point(same_location=False), point()],
        ),
        {GOOD, OTHER},
    )
    assert [item["scope"] for item in kept["prices"]] == ["market"]
    assert len(kept["complaints"]) == 1


def test_an_amount_without_a_number_is_not_a_price():
    kept = research.keep_sourced(profile(prices=[price(amount="Contact dealer for a quote")]), {GOOD, OTHER})
    assert kept["prices"] == []


def test_a_market_price_alone_does_not_keep_a_seller():
    only_market = profile(ratings=[], praise=[], prices=[price(scope="market")])
    assert research.keep_sourced(only_market, {GOOD, OTHER}) is None


def test_urls_match_despite_trailing_slash_and_host_case():
    assert research.normalize_url("https://WWW.Site.com/a/#top") == research.normalize_url(
        "http://www.site.com/a"
    )
    assert research.normalize_url("javascript:alert(1)") is None


def test_filling_a_pool_posts_a_report_to_chat(client, sign_in, make_pool, fake_ai):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    assert reports.run_pending() == 1

    messages = client.get(f"/pools/{pool['id']}/messages", headers=ravi).json()
    posted = messages[-1]
    assert posted["kind"] == "report"
    assert posted["body"] == "Baner Motors lists a price."

    report = client.get(f"/pools/{pool['id']}/reports/{posted['report_id']}", headers=ravi).json()
    assert report["status"] == "ready"
    assert report["sellers"][0]["ratings"][0]["value"] == 4.2
    kinds = [item["kind"] for item in client.get("/notifications", headers=ravi).json()]
    assert "report" in kinds


def test_any_member_can_ask_but_only_once_a_day(client, sign_in, make_pool, fake_ai):
    asha = sign_in()
    pool = make_pool(asha)
    url = f"/pools/{pool['id']}/reports"
    assert client.post(url, headers=asha).status_code == 202
    assert client.post(url, headers=asha).status_code == 409


def test_non_members_cannot_start_or_read_a_report(client, sign_in, make_pool, fake_ai):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    url = f"/pools/{pool['id']}/reports"
    report = client.post(url, headers=asha).json()
    assert client.post(url, headers=ravi).status_code == 403
    assert client.get(f"{url}/{report['id']}", headers=ravi).status_code == 403


def test_one_seller_failing_keeps_the_others(monkeypatch, client, sign_in, make_pool, fake_ai):
    leads = [research.SellerLead(name=name, area=None, website=None) for name in ("Bad", "Good")]

    def extract(notes, urls, schema):
        return research.SellerLeads(sellers=leads) if schema is research.SellerLeads else profile()

    def web_search(prompt, city):
        if "Bad" in prompt:
            raise RuntimeError("search failed")
        return "notes", {GOOD, OTHER}

    monkeypatch.setattr(research, "extract", extract)
    monkeypatch.setattr(research, "web_search", web_search)
    summary, sellers = research.run("Nexon", "car", "Pune")
    assert len(sellers) == 1


def test_nothing_sourced_fails_openly_and_can_be_retried(
    monkeypatch, client, sign_in, make_pool, fake_ai
):
    monkeypatch.setattr(research, "web_search", lambda prompt, city: ("notes", set()))
    asha = sign_in()
    pool = make_pool(asha)
    url = f"/pools/{pool['id']}/reports"
    report = client.post(url, headers=asha).json()
    reports.run_pending()

    assert client.get(f"{url}/{report['id']}", headers=asha).json()["status"] == "failed"
    last = client.get(f"/pools/{pool['id']}/messages", headers=asha).json()[-1]
    assert last["kind"] == "chat"
    assert "couldn't find sellers" in last["body"]
    assert client.post(url, headers=asha).status_code == 202


def test_deleting_a_pool_during_research_is_safe(monkeypatch, client, sign_in, make_pool, fake_ai):
    asha = sign_in()
    pool = make_pool(asha)

    def run(title, category, city):
        client.delete(f"/pools/{pool['id']}", headers=asha)
        return "Summary", [{"name": "Baner Motors"}]

    monkeypatch.setattr(research, "run", run)
    assert client.post(f"/pools/{pool['id']}/reports", headers=asha).status_code == 202
    reports.run_pending()
    assert client.get(f"/pools/{pool['id']}", headers=asha).status_code == 404


def test_without_a_key_research_is_refused_and_pools_still_fill(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2)
    assert client.post(f"/pools/{pool['id']}/reports", headers=asha).status_code == 503
    assert client.post(f"/pools/{pool['id']}/join", headers=ravi).json()["status"] == "ready"


def _result(url: str) -> SimpleNamespace:
    return SimpleNamespace(url=url)


def test_web_search_resumes_paused_turns_and_survives_search_errors(monkeypatch):
    responses = [
        SimpleNamespace(
            stop_reason="pause_turn",
            content=[SimpleNamespace(type="web_search_tool_result", content=[_result(GOOD)])],
        ),
        SimpleNamespace(
            stop_reason="end_turn",
            content=[
                SimpleNamespace(
                    type="web_search_tool_result", content=SimpleNamespace(error_code="max_uses_exceeded")
                ),
                SimpleNamespace(type="text", text="Found one seller"),
            ],
        ),
    ]
    calls = []

    def create(**request):
        calls.append(request)
        return responses[len(calls) - 1]

    fake = SimpleNamespace(messages=SimpleNamespace(create=create))
    monkeypatch.setattr(research.ai, "client", lambda timeout: fake)

    notes, urls = research.web_search("find sellers", "Pune")

    assert notes == "Found one seller"
    assert urls == {GOOD}
    assert calls[1]["messages"][1]["role"] == "assistant"
    assert calls[0]["tools"][0]["type"] == "web_search_20250305"


def test_foundry_requests_leave_out_the_fallback_option(monkeypatch):
    seen = {}

    def create(**request):
        seen.update(request)
        return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text="Hi")])

    fake = SimpleNamespace(messages=SimpleNamespace(create=create))
    monkeypatch.setattr(research.ai, "uses_foundry", lambda: True)
    monkeypatch.setattr(research.ai, "client", lambda: fake)

    assert research.ai._complete("hello") == "Hi"
    assert "fallbacks" not in seen and "betas" not in seen


def queue_report(client, sign_in, make_pool) -> int:
    asha = sign_in()
    return client.post(f"/pools/{make_pool(asha)['id']}/reports", headers=asha).json()["id"]


def test_a_report_waits_in_the_queue_until_a_worker_takes_it(client, sign_in, make_pool, fake_ai):
    asha = sign_in()
    url = f"/pools/{make_pool(asha)['id']}/reports"
    report = client.post(url, headers=asha).json()
    assert report["status"] == "queued"
    assert reports.run_pending() == 1
    assert client.get(f"{url}/{report['id']}", headers=asha).json()["status"] == "ready"


def test_two_workers_never_take_the_same_report(client, sign_in, make_pool, fake_ai):
    report_id = queue_report(client, sign_in, make_pool)
    with SessionLocal() as first, SessionLocal() as second:
        locked = first.scalar(select(SellerReport).where(SellerReport.id == report_id).with_for_update())
        assert locked is not None
        assert reports.claim_next(second) is None
        first.rollback()
        assert reports.claim_next(second) == report_id
        assert reports.claim_next(first) is None


def test_a_job_lost_with_its_worker_is_picked_up_once_more(client, sign_in, make_pool, fake_ai):
    report_id = queue_report(client, sign_in, make_pool)
    with SessionLocal() as db:
        assert reports.claim_next(db) == report_id
        assert reports.claim_next(db) is None

        report = db.get(SellerReport, report_id)
        report.claimed_at = utcnow() - timedelta(hours=1)
        db.commit()
        assert reports.claim_next(db) == report_id

        report = db.get(SellerReport, report_id)
        report.claimed_at = utcnow() - timedelta(hours=1)
        db.commit()
        # Two paid attempts is the limit, so it now fails openly.
        assert reports.claim_next(db) is None
        db.refresh(report)
        assert report.status == ReportStatus.failed
