from app.scoring import tier_info
from app.security import hash_password

ADMIN = {
    "user_id": "11111111-1111-1111-1111-111111111111",
    "user_name": "Admin",
    "user_email": "admin@example.com",
    "password_hash": hash_password("admin123"),
    "role": "admin",
    "status": "active",
    "auth_provider": "email",
}


def register(client, email="ann@example.com", password="secret1"):
    return client.post("/api/auth/register", json={
        "name": "Ann",
        "email": email,
        "password": password,
        "confirmPassword": password,
    })


def test_register_and_me(client):
    response = register(client)
    assert response.status_code == 201
    body = response.json()
    assert body["user"] == {
        "name": "Ann",
        "email": "ann@example.com",
        "role": "student",
        "isGuest": False,
        "provider": "email",
    }
    assert "password" not in body["user"]

    me = client.get("/api/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    assert me.json() == {
        "user": body["user"],
        "totalStars": 0,
        "winStreak": 0,
        "lossStreak": 0,
        "tier": "Warrior",
        "nextTier": "Elite",
        "progressPct": 0,
        "defaultFormat": "MCQ",
        "defaultTimer": True,
        "dailyReminder": True,
    }


def test_duplicate_email_is_case_insensitive(client):
    assert register(client).status_code == 201
    assert register(client, email="ANN@example.com").status_code == 409


def test_password_mismatch(client):
    response = client.post("/api/auth/register", json={
        "name": "Ann",
        "email": "ann@example.com",
        "password": "secret1",
        "confirmPassword": "secret2",
    })
    assert response.status_code == 422


def test_login_wrong_password_and_unknown_email_match(client):
    register(client)
    wrong = client.post("/api/auth/login", json={"email": "ann@example.com", "password": "wrong"})
    unknown = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "secret1"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"] == "Invalid email or password"


def test_suspended_user_blocked(client, fake_db):
    register(client)
    fake_db.tables["users"][0]["status"] = "suspended"
    response = client.post("/api/auth/login", json={"email": "ann@example.com", "password": "secret1"})
    assert response.status_code == 403


def test_guest(client):
    response = client.post("/api/auth/guest")
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["isGuest"] is True
    assert body["user"]["provider"] == "guest"

    me = client.get("/api/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    assert me.json()["totalStars"] == 0


def test_admin_login_needs_google_step(client, fake_db):
    fake_db.tables["users"].append(dict(ADMIN))
    response = client.post("/api/auth/login", json={"email": "admin@example.com", "password": "admin123"})
    assert response.status_code == 200
    body = response.json()
    assert body["step"] == "google_required"
    assert body["pendingToken"]
    assert "token" not in body


def test_maintenance_blocks_students_not_admins(client, fake_db):
    register(client)
    fake_db.tables["users"].append(dict(ADMIN))
    fake_db.tables["system_config"][0]["maintenance_mode"] = True

    assert client.post("/api/auth/guest").status_code == 503
    assert client.post("/api/auth/register", json={
        "name": "Bob",
        "email": "bob@example.com",
        "password": "secret1",
        "confirmPassword": "secret1",
    }).status_code == 503
    assert client.post("/api/auth/login", json={
        "email": "ann@example.com",
        "password": "secret1",
    }).status_code == 503
    assert client.post("/api/auth/login", json={
        "email": "admin@example.com",
        "password": "admin123",
    }).status_code == 200


def test_me_requires_token(client):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_tier_math():
    tiers = [{"name": "Warrior", "min": 0}, {"name": "Elite", "min": 15}]
    assert tier_info(0, tiers) == {"tier": "Warrior", "next_tier": "Elite", "progress_pct": 0}
    assert tier_info(7, tiers) == {"tier": "Warrior", "next_tier": "Elite", "progress_pct": 47}
    assert tier_info(15, tiers) == {"tier": "Elite", "next_tier": None, "progress_pct": 100}
