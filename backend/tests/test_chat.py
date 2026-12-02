from types import SimpleNamespace

import anthropic
import httpx

from app import ai
from app.config import settings


def test_members_can_chat_and_poll_for_new_messages(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"
    welcome_id = client.get(url, headers=headers).json()[-1]["id"]

    posted = client.post(url, json={"body": "Hi all"}, headers=headers)

    assert posted.status_code == 201
    assert posted.json()["author_name"] == "Asha"
    new = client.get(url, params={"after_id": welcome_id}, headers=headers).json()
    assert [m["body"] for m in new] == ["Hi all"]


def test_non_members_cannot_read_or_post(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    other = sign_in("+919800000002", "Ravi")
    url = f"/pools/{pool['id']}/messages"

    assert client.get(url, headers=other).status_code == 403
    assert client.post(url, json={"body": "Hi"}, headers=other).status_code == 403


def test_messages_never_expose_phone_numbers(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"
    client.post(url, json={"body": "Hi"}, headers=headers)
    assert "+9198" not in client.get(url, headers=headers).text


def test_closed_pool_rejects_new_messages(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    client.post(f"/pools/{pool['id']}/close", headers=headers)
    url = f"/pools/{pool['id']}/messages"
    assert client.post(url, json={"body": "Hi"}, headers=headers).status_code == 409


def test_mentioning_ai_gets_a_reply(client, sign_in, make_pool, monkeypatch):
    seen = []

    def fake_complete(prompt):
        seen.append(prompt)
        return "Try asking two dealers."

    monkeypatch.setattr(ai, "_complete", fake_complete)
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"

    client.post(url, json={"body": "@ai what next?"}, headers=headers)

    last = client.get(url, headers=headers).json()[-1]
    assert last["is_ai"] is True
    assert last["author_name"] == "Toli AI"
    assert last["body"] == "Try asking two dealers."
    assert "Asha: @ai what next?" in seen[0]


def test_ai_is_not_triggered_by_lookalike_words(client, sign_in, make_pool, monkeypatch):
    monkeypatch.setattr(ai, "_complete", lambda prompt: "should not appear")
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"

    client.post(url, json={"body": "mail me at me@ai.com or @aisha"}, headers=headers)

    assert all(m["body"] != "should not appear" for m in client.get(url, headers=headers).json())


def test_reply_falls_back_when_ai_is_unavailable(client, sign_in, make_pool):
    headers = sign_in()
    pool = make_pool(headers)
    url = f"/pools/{pool['id']}/messages"

    client.post(url, json={"body": "@ai help"}, headers=headers)

    last = client.get(url, headers=headers).json()[-1]
    assert last["is_ai"] is True
    assert "can't answer right now" in last["body"]


class FakeMessages:
    def __init__(self, response=None, error=None):
        self.response = response
        self.error = error
        self.kwargs = None

    def create(self, **kwargs):
        self.kwargs = kwargs
        if self.error:
            raise self.error
        return self.response


def fake_client(messages):
    return SimpleNamespace(beta=SimpleNamespace(messages=messages))


def test_complete_requests_the_configured_model_and_reads_text(monkeypatch):
    messages = FakeMessages(
        SimpleNamespace(
            stop_reason="end_turn",
            content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=" Hello ")],
        )
    )
    monkeypatch.setattr(ai, "client", lambda: fake_client(messages))

    assert ai._complete("hi") == "Hello"
    assert messages.kwargs["model"] == settings.ai_model
    assert messages.kwargs["fallbacks"] == "default"


def test_complete_returns_nothing_on_refusal(monkeypatch):
    response = SimpleNamespace(stop_reason="refusal", content=[])
    monkeypatch.setattr(ai, "client", lambda: fake_client(FakeMessages(response)))
    assert ai._complete("hi") is None


def test_complete_returns_nothing_on_api_error(monkeypatch):
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    error = anthropic.APIConnectionError(request=request)
    monkeypatch.setattr(ai, "client", lambda: fake_client(FakeMessages(error=error)))
    assert ai._complete("hi") is None


def test_chat_opens_on_the_newest_messages_and_pages_back(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    url = f"/pools/{pool['id']}/messages"
    sent = [
        client.post(url, json={"body": str(number)}, headers=asha).json()["id"]
        for number in range(5)
    ]

    newest = client.get(url, params={"limit": 2}, headers=asha).json()
    assert [message["body"] for message in newest] == ["3", "4"]

    older = client.get(url, params={"limit": 2, "before_id": newest[0]["id"]}, headers=asha).json()
    assert [message["body"] for message in older] == ["1", "2"]

    forward = client.get(url, params={"after_id": sent[-2]}, headers=asha).json()
    assert [message["body"] for message in forward] == ["4"]
