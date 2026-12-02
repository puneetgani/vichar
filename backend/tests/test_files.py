import pytest

from app.config import settings

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 64
PDF = b"%PDF-1.7\n" + b"0" * 64


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))


def upload(client, pool_id, headers, kind="photo", data=JPEG, name="car.jpg", content_type="image/jpeg"):
    return client.post(
        f"/pools/{pool_id}/files",
        data={"kind": kind},
        files={"file": (name, data, content_type)},
        headers=headers,
    )


def test_poster_adds_a_group_picture_that_anyone_can_load(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    assert upload(client, pool["id"], asha, kind="cover").status_code == 201

    loaded = client.get(f"/pools/{pool['id']}", headers=asha).json()
    response = client.get(loaded["cover_url"])
    assert response.status_code == 200
    assert response.content == JPEG
    assert response.headers["x-content-type-options"] == "nosniff"
    assert client.get(f"/public/pools/{pool['share_code']}").json()["cover_url"] == loaded["cover_url"]


def test_a_new_group_picture_replaces_the_old_one(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    upload(client, pool["id"], asha, kind="cover")
    first = client.get(f"/pools/{pool['id']}", headers=asha).json()["cover_url"]
    upload(client, pool["id"], asha, kind="cover")
    assert client.get(f"/pools/{pool['id']}", headers=asha).json()["cover_url"] != first


def test_only_the_poster_can_upload(client, sign_in, make_pool):
    pool = make_pool(sign_in())
    ravi = sign_in("+919800000002", "Ravi")
    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    assert upload(client, pool["id"], ravi).status_code == 403


def test_file_type_comes_from_the_bytes_not_the_name(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    fake = upload(client, pool["id"], asha, data=b"<script>alert(1)</script>", name="car.jpg")
    assert fake.status_code == 415
    assert upload(client, pool["id"], asha, kind="document", data=JPEG, name="a.pdf").status_code == 415


def test_oversized_files_and_too_many_photos_are_refused(client, sign_in, make_pool, monkeypatch):
    asha = sign_in()
    pool = make_pool(asha)
    for _ in range(8):
        assert upload(client, pool["id"], asha).status_code == 201
    assert upload(client, pool["id"], asha).status_code == 409

    monkeypatch.setattr("app.routers.files.MAX_IMAGE_BYTES", 10)
    assert upload(client, pool["id"], asha, kind="cover").status_code == 413


def test_documents_are_for_members_only(client, sign_in, make_pool):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    stored = upload(client, pool["id"], asha, kind="document", data=PDF, name="brochure.pdf", content_type="application/pdf").json()

    assert client.get(f"/pools/{pool['id']}", headers=ravi).json()["document_count"] == 1
    assert client.get(f"/pools/{pool['id']}/documents", headers=ravi).status_code == 403
    assert client.post(f"/pools/{pool['id']}/documents/{stored['id']}/link", headers=ravi).status_code == 403

    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    assert client.get(f"/pools/{pool['id']}/documents", headers=ravi).json()[0]["filename"] == "brochure.pdf"
    link = client.post(f"/pools/{pool['id']}/documents/{stored['id']}/link", headers=ravi).json()["url"]
    response = client.get(link)
    assert response.status_code == 200
    assert response.content == PDF


def test_public_file_route_never_serves_documents_or_bad_tokens(client, sign_in, make_pool):
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import PoolFile

    asha = sign_in()
    pool = make_pool(asha)
    upload(client, pool["id"], asha, kind="document", data=PDF, name="a.pdf")
    with SessionLocal() as db:
        stored_name = db.scalar(select(PoolFile.stored_name))
    assert client.get(f"/public/files/{stored_name}").status_code == 404
    assert client.get("/public/documents/not-a-token").status_code == 404
    # A sign-in token isn't a document link.
    assert client.get(f"/public/documents/{asha['Authorization'].split()[1]}").status_code == 404


def test_uploaded_names_cannot_escape_or_break_headers(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    stored = upload(client, pool["id"], asha, name='../../etc/pa"ss\r\nwd.jpg').json()
    assert "/" not in stored["filename"]
    assert '"' not in stored["filename"]
    assert "\n" not in stored["filename"]


def test_creator_deletes_a_pool_with_everything_in_it(client, sign_in, make_pool, tmp_path):
    asha = sign_in()
    ravi = sign_in("+919800000002", "Ravi")
    pool = make_pool(asha)
    client.post(f"/pools/{pool['id']}/join", headers=ravi)
    client.post(f"/pools/{pool['id']}/messages", json={"body": "Hello"}, headers=ravi)
    upload(client, pool["id"], asha, kind="cover")
    upload(client, pool["id"], asha, kind="document", data=PDF, name="a.pdf")
    assert len(list(tmp_path.iterdir())) == 2

    assert client.delete(f"/pools/{pool['id']}", headers=ravi).status_code == 403
    assert client.get(f"/pools/{pool['id']}", headers=ravi).status_code == 200

    assert client.delete(f"/pools/{pool['id']}", headers=asha).status_code == 204
    assert client.get(f"/pools/{pool['id']}", headers=ravi).status_code == 404
    assert client.get("/chats", headers=ravi).json() == []
    assert client.get("/notifications", headers=asha).json() == []
    assert list(tmp_path.iterdir()) == []
    assert client.delete(f"/pools/{pool['id']}", headers=asha).status_code == 404


def test_percent_encoded_names_from_the_app_are_decoded(client, sign_in, make_pool):
    asha = sign_in()
    pool = make_pool(asha)
    stored = upload(client, pool["id"], asha, kind="document", data=PDF, name="Kitchen%20brochure.pdf").json()
    assert stored["filename"] == "Kitchen brochure.pdf"
    escaped = upload(client, pool["id"], asha, name="..%2F..%2Fetc%2Fpasswd.jpg").json()
    assert escaped["filename"] == "passwd.jpg"
