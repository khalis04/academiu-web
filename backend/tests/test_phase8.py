from app.security import hash_password


def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann", "email": email,
        "password": "secret1", "confirmPassword": "secret1",
    }).json()["token"]


def test_update_profile(client, fake_db):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    resp = client.patch("/api/me", json={"name": "Annie", "email": "annie@example.com"}, headers=headers)
    assert resp.status_code == 200
    assert resp.json()["name"] == "Annie"
    assert fake_db.tables["users"][0]["user_email"] == "annie@example.com"


def test_update_profile_duplicate_email(client):
    register(client, email="ann@example.com")
    token2 = register(client, email="bob@example.com")
    headers = {"Authorization": f"Bearer {token2}"}
    resp = client.patch("/api/me", json={"name": "Bob", "email": "ann@example.com"}, headers=headers)
    assert resp.status_code == 409


def test_change_password(client):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    ok = client.put("/api/me/password", json={"currentPassword": "secret1", "newPassword": "secret2"}, headers=headers)
    assert ok.status_code == 204

    # Changing the password revokes tokens issued before the change.
    assert client.get("/api/me", headers=headers).status_code == 401

    fresh = client.post("/api/auth/login", json={"email": "ann@example.com", "password": "secret2"}).json()["token"]
    wrong = client.put("/api/me/password", json={"currentPassword": "nope", "newPassword": "secret3"},
                       headers={"Authorization": f"Bearer {fresh}"})
    assert wrong.status_code == 400


def test_change_password_google_account(client, fake_db):
    fake_db.tables["users"].append({
        "user_id": "g-1", "user_name": "Google", "user_email": "g@gmail.com",
        "password_hash": None, "role": "student", "status": "active", "auth_provider": "google",
    })
    from app.security import create_token
    token = create_token("g-1", "student", "full", 3600)
    resp = client.put("/api/me/password", json={"currentPassword": "x", "newPassword": "secret2"},
                      headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 400


def test_update_preferences(client, fake_db):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    resp = client.put("/api/me/preferences", json={
        "defaultFormat": "Fill-in-the-Blank", "defaultTimer": False, "dailyReminder": False,
    }, headers=headers)
    assert resp.status_code == 204
    assert fake_db.tables["users"][0]["default_format"] == "FILL_BLANK"

    me = client.get("/api/me", headers=headers).json()
    assert me["defaultFormat"] == "FILL_BLANK"
    assert me["defaultTimer"] is False
    assert me["dailyReminder"] is False


def test_rate_limit_login(client):
    from app.ratelimit import limiter
    limiter.enabled = True
    try:
        codes = [
            client.post("/api/auth/login", json={"email": "x@y.com", "password": "p"}).status_code
            for _ in range(6)
        ]
    finally:
        limiter.enabled = False
    assert codes[-1] == 429
    assert codes[0] == 401
