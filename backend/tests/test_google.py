import pytest
from fastapi import HTTPException

from app import security
from app.security import hash_password


def add_admin(fake_db, email="admin@example.com"):
    fake_db.tables["users"].append({
        "user_id": "11111111-1111-1111-1111-111111111111",
        "user_name": "Admin",
        "user_email": email,
        "password_hash": hash_password("admin123"),
        "role": "admin",
        "status": "active",
        "auth_provider": "email",
        "total_stars": 0,
        "win_streak": 0,
        "loss_streak": 0,
    })


def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann",
        "email": email,
        "password": "secret1",
        "confirmPassword": "secret1",
    })


def test_google_new_student_creates_account(client, fake_db, monkeypatch):
    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "new@gmail.com", "email_verified": True, "name": "New Person",
    })
    response = client.post("/api/auth/google", json={"idToken": "fake-token"})
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["provider"] == "google"
    assert body["user"]["email"] == "new@gmail.com"
    assert body["user"]["isGuest"] is False
    assert fake_db.tables["users"][0]["password_hash"] is None


def test_google_existing_student_signs_in(client, fake_db, monkeypatch):
    register(client)
    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "ann@example.com", "email_verified": True, "name": "Ann",
    })
    response = client.post("/api/auth/google", json={"idToken": "fake-token"})
    assert response.status_code == 200
    assert response.json()["user"]["email"] == "ann@example.com"
    assert len(fake_db.tables["users"]) == 1  # no duplicate row


def test_google_admin_must_use_admin_flow(client, fake_db, monkeypatch):
    add_admin(fake_db)
    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "admin@example.com", "email_verified": True,
    })
    response = client.post("/api/auth/google", json={"idToken": "fake-token"})
    assert response.status_code == 403


def test_admin_google_verify_success(client, fake_db, monkeypatch):
    add_admin(fake_db)
    pending = client.post("/api/auth/login", json={
        "email": "admin@example.com", "password": "admin123",
    }).json()["pendingToken"]

    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "admin@example.com", "email_verified": True,
    })
    response = client.post("/api/auth/admin/google-verify", json={
        "pendingToken": pending, "idToken": "fake-token",
    })
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["role"] == "admin"
    claims = security.decode_token(body["token"])
    assert claims["scope"] == "full" and claims["role"] == "admin"


def test_admin_google_verify_wrong_email(client, fake_db, monkeypatch):
    add_admin(fake_db)
    pending = client.post("/api/auth/login", json={
        "email": "admin@example.com", "password": "admin123",
    }).json()["pendingToken"]

    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "someone.else@gmail.com", "email_verified": True,
    })
    response = client.post("/api/auth/admin/google-verify", json={
        "pendingToken": pending, "idToken": "fake-token",
    })
    assert response.status_code == 403


def test_admin_verify_rejects_full_token(client, fake_db, monkeypatch):
    token = register(client).json()["token"]
    monkeypatch.setattr("app.security.verify_google_token", lambda token: {
        "email": "ann@example.com", "email_verified": True,
    })
    response = client.post("/api/auth/admin/google-verify", json={
        "pendingToken": token, "idToken": "fake-token",
    })
    assert response.status_code == 401


def test_google_unverified_email_rejected(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setattr(security.google_id_token, "verify_oauth2_token", lambda *a, **k: {
        "email": "x@y.com", "email_verified": False,
    })
    with pytest.raises(HTTPException) as exc:
        security.verify_google_token("token")
    assert exc.value.status_code == 401


def test_google_invalid_token_rejected(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client")

    def raise_value_error(*args, **kwargs):
        raise ValueError("bad token")

    monkeypatch.setattr(security.google_id_token, "verify_oauth2_token", raise_value_error)
    with pytest.raises(HTTPException) as exc:
        security.verify_google_token("token")
    assert exc.value.status_code == 401


def test_google_missing_config(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    with pytest.raises(HTTPException) as exc:
        security.verify_google_token("token")
    assert exc.value.status_code == 503
