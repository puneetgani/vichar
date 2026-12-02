from datetime import UTC, datetime, timedelta


def test_search_and_city_filters_and_counts(client, sign_in, make_pool):
    asha = sign_in()
    make_pool(asha, title="Tata Nexon EV", city="Pune")
    make_pool(asha, title="100% solar panels", city="pune")
    make_pool(asha, title="Maruti Vitara", city="Noida")

    found = client.get("/pools", params={"q": "nexon"}, headers=asha).json()
    assert [pool["title"] for pool in found] == ["Tata Nexon EV"]
    literal = client.get("/pools", params={"q": "100%"}, headers=asha).json()
    assert [pool["title"] for pool in literal] == ["100% solar panels"]

    cities = client.get("/cities", headers=asha).json()
    assert [(city["pool_count"]) for city in cities] == [2, 1]
    assert cities[0]["city"].lower() == "pune"


def test_members_list_poster_first_and_previews_have_names_only(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)

    members = client.get(f"/pools/{pool['id']}/members", headers=ravi).json()
    assert [(m["name"], m["is_creator"]) for m in members] == [("Asha", True), ("Ravi", False)]
    assert all("phone" not in member for member in members)

    listed = client.get("/pools", headers=ravi).json()[0]
    assert listed["member_preview"] == ["Asha", "Ravi"]


def test_preview_names_the_poster(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    preview = client.get(f"/public/pools/{pool['share_code']}").json()
    assert preview["creator_name"] == "Asha"
    assert preview["deadline"] is None


def test_join_posts_a_join_event_then_a_ready_event(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)

    messages = client.get(f"/pools/{pool['id']}/messages", headers=asha).json()
    assert [message["kind"] for message in messages] == ["chat", "join", "ready"]
    assert messages[1]["body"] == "Ravi joined"
    assert "Asha" in messages[2]["body"]


def test_seller_draft_is_only_for_the_poster_once_ready(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha, target_size=2)
    url = f"/pools/{pool['id']}/seller-draft"
    assert client.get(url, headers=asha).status_code == 409

    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    assert client.get(url, headers=ravi).status_code == 403
    draft = client.get(url, headers=asha).json()["body"]
    assert "2 buyers in Mumbai" in draft
    assert draft.endswith("Asha")


def test_chats_show_latest_message_and_unread_until_read(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    older = make_pool(asha, title="Older pool")
    newer = make_pool(asha, title="Newer pool")
    client.post(f"/pools/{older['id']}/join", headers=ravi)
    client.post(f"/pools/{newer['id']}/join", headers=ravi)
    sent = client.post(f"/pools/{older['id']}/messages", json={"body": "Hello"}, headers=ravi).json()

    chats = client.get("/chats", headers=asha).json()
    assert [chat["pool"]["title"] for chat in chats] == ["Older pool", "Newer pool"]
    assert chats[0]["last_message"]["body"] == "Hello"
    # Welcome and join and the message for Asha, who posted the welcome's pool.
    assert chats[0]["unread_count"] == 3

    # The sender's own message never counts as unread.
    ravi_chats = client.get("/chats", headers=ravi).json()
    assert ravi_chats[0]["unread_count"] == 1

    response = client.post(f"/pools/{older['id']}/read", json={"last_id": sent["id"]}, headers=asha)
    assert response.status_code == 204
    assert client.get("/chats", headers=asha).json()[0]["unread_count"] == 0
    # Reading an older id doesn't bring unread messages back.
    client.post(f"/pools/{older['id']}/read", json={"last_id": 1}, headers=asha)
    assert client.get("/chats", headers=asha).json()[0]["unread_count"] == 0


def test_notifications_cover_joins_mentions_and_ai_answers(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    client.post(f"/pools/{pool['id']}/messages", json={"body": "Hi @asha, any news?"}, headers=ravi)
    client.post(f"/pools/{pool['id']}/messages", json={"body": "Hi @ashapurna"}, headers=ravi)
    client.post(f"/pools/{pool['id']}/messages", json={"body": "@ai help"}, headers=asha)

    feed = client.get("/notifications", headers=asha).json()
    assert [item["kind"] for item in feed] == ["answer", "mention", "join"]
    assert feed[1]["actor_name"] == "Ravi"
    assert all(item["unread"] for item in feed)

    # Ravi joined after nothing else happened, and his own join isn't news to him.
    assert client.get("/notifications", headers=ravi).json() == []

    assert client.post("/notifications/read", headers=asha).status_code == 204
    assert not any(item["unread"] for item in client.get("/notifications", headers=asha).json())


def test_muted_pool_is_left_out_of_notifications(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)

    muted = client.put(f"/pools/{pool['id']}/mute", json={"muted": True}, headers=asha).json()
    assert muted["muted"] is True
    assert client.get("/notifications", headers=asha).json() == []
    assert client.get(f"/pools/{pool['id']}", headers=ravi).json()["muted"] is False


def test_only_members_can_mute_or_mark_read(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    ravi = sign_in("+919800000002", "Ravi")
    assert client.put(f"/pools/{pool['id']}/mute", json={"muted": True}, headers=ravi).status_code == 403
    assert client.post(f"/pools/{pool['id']}/read", json={"last_id": 1}, headers=ravi).status_code == 403


def test_deadline_is_returned_for_days_left(client, sign_in, make_pool):
    deadline = (datetime.now(UTC) + timedelta(days=9)).isoformat()
    pool = make_pool(sign_in(), deadline=deadline)
    assert pool["deadline"] is not None
