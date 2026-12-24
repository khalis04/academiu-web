from app.security import create_token, hash_password

ADMIN_ID = "11111111-1111-1111-1111-111111111111"


def register(client, email="ann@example.com"):
    resp = client.post("/api/auth/register", json={
        "name": "Ann",
        "email": email,
        "password": "secret1",
        "confirmPassword": "secret1",
    })
    return resp.json()["token"]


def add_admin(fake_db):
    fake_db.tables["users"].append({
        "user_id": ADMIN_ID,
        "user_name": "Admin",
        "user_email": "admin@example.com",
        "password_hash": hash_password("admin123"),
        "role": "admin",
        "status": "active",
        "auth_provider": "email",
        "total_stars": 0,
        "win_streak": 0,
        "loss_streak": 0,
    })
    return create_token(ADMIN_ID, "admin", "full", 3600)


def seed_season(fake_db, user_id, season_id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", is_current=True):
    fake_db.tables.setdefault("season", []).append({
        "season_id": season_id,
        "user_id": user_id,
        "name": "Semester 1",
        "duration_years": 0,
        "duration_months": 6,
        "is_current": is_current,
        "created_at": "now",
        "ended_at": None if is_current else "now",
        "final_stars": None,
        "final_tier": None,
    })


def user_id_of(fake_db):
    return fake_db.tables["users"][0]["user_id"]


# --- config ---

def test_public_config_no_auth(client):
    response = client.get("/api/config/public")
    assert response.status_code == 200
    assert response.json() == {"announcement": "", "maintenanceMode": False}


def test_full_config_requires_auth(client):
    assert client.get("/api/config").status_code == 401


def test_full_config_student(client):
    token = register(client)
    response = client.get("/api/config", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    body = response.json()
    assert body["passTarget"] == 60
    assert body["tiers"][0] == {"name": "Warrior", "min": 0}


def test_put_config_requires_admin(client):
    token = register(client)
    assert client.put("/api/config", json={}, headers={"Authorization": f"Bearer {token}"}).status_code == 403


def test_put_config_admin_updates_and_audits(client, fake_db):
    token = add_admin(fake_db)
    body = {
        "passTarget": 70,
        "winStreakTrigger": 5,
        "lossStreakTrigger": 2,
        "minQuestions": 10,
        "countdownMinutes": 5,
        "announcement": "hi",
        "maintenanceMode": False,
        "tiers": [{"name": "Warrior", "min": 0}, {"name": "Elite", "min": 15}],
    }
    response = client.put("/api/config", json=body, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert fake_db.tables["system_config"][0]["pass_target"] == 70
    assert fake_db.tables["audit_log"][0]["action"] == "RULES_UPDATED"


def test_put_config_invalid_tiers(client, fake_db):
    token = add_admin(fake_db)
    body = {
        "passTarget": 70,
        "winStreakTrigger": 5,
        "lossStreakTrigger": 2,
        "minQuestions": 10,
        "countdownMinutes": 5,
        "announcement": "",
        "maintenanceMode": False,
        "tiers": [{"name": "A", "min": 0}, {"name": "B", "min": 3}],
    }
    assert client.put("/api/config", json=body, headers={"Authorization": f"Bearer {token}"}).status_code == 422


# --- seasons ---

def test_current_season_none(client):
    token = register(client)
    response = client.get("/api/seasons/current", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json() is None


def test_create_season_archives_and_resets(client, fake_db):
    token = register(client)
    uid = user_id_of(fake_db)
    seed_season(fake_db, uid, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", is_current=True)

    response = client.post("/api/seasons", json={
        "name": "New Term", "durationYears": 1, "durationMonths": 0,
    }, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 201
    assert response.json()["name"] == "New Term"

    seasons = fake_db.tables["season"]
    assert any(s["season_id"] == "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" and s["is_current"] is False for s in seasons)


def test_create_season_zero_duration(client):
    token = register(client)
    response = client.post("/api/seasons", json={
        "name": "X", "durationYears": 0, "durationMonths": 0,
    }, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 422


def test_patch_season(client, fake_db):
    token = register(client)
    seed_season(fake_db, user_id_of(fake_db))
    response = client.patch("/api/seasons/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", json={
        "name": "Renamed", "durationYears": 1, "durationMonths": 0,
    }, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["name"] == "Renamed"


def test_delete_current_season_conflict(client, fake_db):
    token = register(client)
    seed_season(fake_db, user_id_of(fake_db), is_current=True)
    response = client.delete("/api/seasons/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 409


def test_archived_seasons_include_subjects_and_drills(client, fake_db):
    token = register(client)
    uid = user_id_of(fake_db)
    seed_season(fake_db, uid, "season-old", is_current=False)
    fake_db.tables["subject"] = [{"subject_id": "sub-1", "season_id": "season-old", "user_id": uid, "name": "Math", "credit_hours": 3}]
    fake_db.tables["practice_session"] = [{"session_id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "season_id": "season-old", "user_id": uid, "status": "submitted"}]

    response = client.get("/api/seasons/archived", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    season = response.json()[0]
    assert season["id"] == "season-old"
    assert season["subjects"][0]["name"] == "Math"
    assert season["drills"][0]["session_id"] == "dddddddd-dddd-4ddd-8ddd-dddddddddddd"


# --- subjects ---

def test_subject_requires_season(client):
    token = register(client)
    response = client.post("/api/subjects", json={"name": "Math"}, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 400


def test_create_subject(client, fake_db):
    token = register(client)
    seed_season(fake_db, user_id_of(fake_db))
    response = client.post("/api/subjects", json={"name": "Math", "creditHours": 3},
                           headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 201
    assert response.json()["name"] == "Math"


def test_duplicate_subject_case_insensitive(client, fake_db):
    token = register(client)
    seed_season(fake_db, user_id_of(fake_db))
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/subjects", json={"name": "Math"}, headers=headers).status_code == 201
    assert client.post("/api/subjects", json={"name": "math"}, headers=headers).status_code == 409


def test_delete_subject(client, fake_db):
    token = register(client)
    seed_season(fake_db, user_id_of(fake_db))
    headers = {"Authorization": f"Bearer {token}"}
    client.post("/api/subjects", json={"name": "Math"}, headers=headers)
    subject_id = fake_db.tables["subject"][0]["subject_id"]
    response = client.delete(f"/api/subjects/{subject_id}", headers=headers)
    assert response.status_code == 204
    assert fake_db.tables["subject"] == []
