def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann", "email": email,
        "password": "secret1", "confirmPassword": "secret1",
    }).json()["token"]


def uid(fake_db):
    return fake_db.tables["users"][0]["user_id"]


# --- exam results ---

def test_exam_result_crud(client, fake_db):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    created = client.post("/api/exam-results", json={
        "subjectName": "Math", "score": 55, "maxScore": 100, "source": "previous", "examDate": "2026-08-14",
    }, headers=headers)
    assert created.status_code == 201
    exam_id = created.json()["id"]

    assert client.get("/api/exam-results", headers=headers).json()[0]["id"] == exam_id

    patched = client.patch(f"/api/exam-results/{exam_id}", json={
        "subjectName": "Math", "score": 70, "maxScore": 100, "source": "system", "examDate": "2026-08-14",
    }, headers=headers)
    assert patched.json()["score"] == 70

    assert client.delete(f"/api/exam-results/{exam_id}", headers=headers).status_code == 204
    assert client.get("/api/exam-results", headers=headers).json() == []


def test_exam_result_validation(client):
    token = register(client)
    headers = {"Authorization": f"Bearer {token}"}
    too_high = client.post("/api/exam-results", json={
        "subjectName": "Math", "score": 120, "maxScore": 100, "source": "previous", "examDate": "2026-08-14",
    }, headers=headers)
    assert too_high.status_code == 422

    bad_source = client.post("/api/exam-results", json={
        "subjectName": "Math", "score": 50, "maxScore": 100, "source": "nope", "examDate": "2026-08-14",
    }, headers=headers)
    assert bad_source.status_code == 422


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
    fake_db.tables["subject"] = [{"subject_id": "subject-1", "user_id": user, "season_id": "season-1", "name": "Math", "credit_hours": 3}]
    fake_db.tables["practice_session"] = [{
        "session_id": "d1", "user_id": user, "season_id": "season-1", "subject_id": "subject-1",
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
    assert client.get("/api/reports/achievement", headers=headers).json() == []


def test_achievement_report(client, fake_db):
    token = register(client)
    user = uid(fake_db)
    fake_db.tables["exam_result"] = [
        {"exam_id": "e1", "user_id": user, "subject_name": "Math", "score": 50, "max_score": 100, "source": "previous", "exam_date": "2026-08-14"},
        {"exam_id": "e2", "user_id": user, "subject_name": "Math", "score": 80, "max_score": 100, "source": "system", "exam_date": "2026-10-01"},
    ]
    resp = client.get("/api/reports/achievement", headers={"Authorization": f"Bearer {token}"})
    assert resp.json() == [{
        "subject": "Math", "previousPercentage": 50, "systemPercentage": 80, "difference": -30,
    }]
