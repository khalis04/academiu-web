def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann", "email": email,
        "password": "secret1", "confirmPassword": "secret1",
    }).json()["token"]


def uid(fake_db):
    return fake_db.tables["users"][0]["user_id"]


# --- weakness records ---

def test_weakness_records_crud(client):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    created = client.post("/api/weakness-records", json={
        "subjectName": "Math", "type": "calculation", "validated": True,
    }, headers=headers)
    assert created.status_code == 201
    record_id = created.json()["id"]

    listed = client.get("/api/weakness-records", headers=headers).json()
    assert listed[0]["type"] == "calculation"

    patched = client.patch(f"/api/weakness-records/{record_id}", json={"validated": False}, headers=headers)
    assert patched.json()["validated"] is False

    assert client.delete(f"/api/weakness-records/{record_id}", headers=headers).status_code == 204


def test_weakness_record_bad_type(client):
    token = register(client)
    resp = client.post("/api/weakness-records", json={
        "subjectName": "Math", "type": "reading", "validated": False,
    }, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 422


# --- computed weaknesses ---

def test_computed_weaknesses(client, fake_db):
    token = register(client)
    user = uid(fake_db)
    fake_db.tables["subject"] = [{"subject_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "user_id": user, "season_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "name": "Math", "credit_hours": 3}]
    fake_db.tables["practice_session"] = [{
        "session_id": "d1", "user_id": user, "season_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "subject_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "subtopic": "addition", "score": 40, "correct_count": 4, "total_questions": 10,
        "status": "submitted", "submitted_at": "2026-11-01",
    }]
    resp = client.get("/api/weaknesses", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json() == [{
        "topic": "Math", "subtopic": "addition", "avgScore": 40, "missedCount": 6, "lastSeen": "2026-11-01",
    }]


# --- reports ---

def test_reports_empty(client):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    perf = client.get("/api/reports/performance", headers=headers)
    assert perf.status_code == 200
    assert perf.json()["scoresOverTime"] == []

