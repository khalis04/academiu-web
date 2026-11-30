from app.security import create_token

ADMIN_ID = "11111111-1111-1111-1111-111111111111"


def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann", "email": email,
        "password": "secret1", "confirmPassword": "secret1",
    }).json()["token"]


def add_admin(fake_db, admin_id=ADMIN_ID, email="admin@example.com"):
    fake_db.tables["users"].append({
        "user_id": admin_id, "user_name": "Admin", "user_email": email,
        "role": "admin", "status": "active", "auth_provider": "email",
        "total_stars": 0, "win_streak": 0, "loss_streak": 0,
    })
    return create_token(admin_id, "admin", "full", 3600)


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_admin_requires_admin(client):
    token = register(client)
    assert client.get("/api/admin/users", headers=auth(token)).status_code == 403
    assert client.get("/api/admin/telemetry", headers=auth(token)).status_code == 403


def test_list_users_no_password(client, fake_db):
    register(client)
    admin = add_admin(fake_db)
    data = client.get("/api/admin/users", headers=auth(admin)).json()
    assert len(data) == 2
    student = next(u for u in data if u["role"] == "student")
    assert student["stars"] == 0 and student["tier"] == "Warrior"
    assert "password" not in student


def test_patch_promotes_and_audits(client, fake_db):
    register(client)
    student_id = fake_db.tables["users"][0]["user_id"]
    admin = add_admin(fake_db)
    resp = client.patch(f"/api/admin/users/{student_id}", json={"role": "admin"}, headers=auth(admin))
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"
    assert fake_db.tables["audit_log"][-1]["action"] == "USER_PROMOTED"


def test_cannot_demote_self(client, fake_db):
    admin = add_admin(fake_db)
    assert client.patch(f"/api/admin/users/{ADMIN_ID}", json={"role": "student"}, headers=auth(admin)).status_code == 409
    assert client.patch(f"/api/admin/users/{ADMIN_ID}", json={"status": "suspended"}, headers=auth(admin)).status_code == 409


def test_reset_progress_keeps_previous_results(client, fake_db):
    register(client)
    student_id = fake_db.tables["users"][0]["user_id"]
    admin = add_admin(fake_db)

    fake_db.tables["season"] = [{"season_id": "s1", "user_id": student_id, "name": "S1",
                                 "duration_years": 0, "duration_months": 6, "is_current": True, "created_at": "now"}]
    fake_db.tables["subject"] = [{"subject_id": "sub-1", "user_id": student_id, "season_id": "s1", "name": "Math", "credit_hours": 3}]
    fake_db.tables["practice_session"] = [{"session_id": "d1", "user_id": student_id, "season_id": "s1", "subject_id": "sub-1", "status": "submitted"}]
    fake_db.tables["weakness_record"] = [{"weakness_id": "w1", "user_id": student_id, "subject_name": "Math", "type": "calculation", "validated": False}]
    fake_db.tables["exam_result"] = [
        {"exam_id": "e1", "user_id": student_id, "subject_name": "Math", "score": 50, "max_score": 100, "source": "previous", "exam_date": "2026-08-14"},
        {"exam_id": "e2", "user_id": student_id, "subject_name": "Math", "score": 80, "max_score": 100, "source": "system", "exam_date": "2026-10-01"},
    ]

    resp = client.post(f"/api/admin/users/{student_id}/reset-progress", headers=auth(admin))
    assert resp.status_code == 204
    assert fake_db.tables["season"] == []
    assert fake_db.tables["subject"] == []
    assert fake_db.tables["practice_session"] == []
    assert fake_db.tables["weakness_record"] == []
    assert [r["source"] for r in fake_db.tables["exam_result"]] == ["previous"]
    assert fake_db.tables["users"][0]["total_stars"] == 0


def test_delete_account_and_self_conflict(client, fake_db):
    register(client)
    student_id = fake_db.tables["users"][0]["user_id"]
    admin = add_admin(fake_db)
    fake_db.tables["exam_result"] = [{"exam_id": "e1", "user_id": student_id, "subject_name": "Math",
                                      "score": 50, "max_score": 100, "source": "previous", "exam_date": "2026-08-14"}]

    assert client.delete(f"/api/admin/users/{ADMIN_ID}", headers=auth(admin)).status_code == 409

    resp = client.delete(f"/api/admin/users/{student_id}", headers=auth(admin))
    assert resp.status_code == 204
    assert fake_db.tables["exam_result"] == []
    assert all(u["user_id"] != student_id for u in fake_db.tables["users"])
    assert fake_db.tables["audit_log"][-1]["action"] == "ACCOUNT_DELETED"


def test_telemetry(client, fake_db):
    register(client)
    admin = add_admin(fake_db)
    data = client.get("/api/admin/telemetry", headers=auth(admin)).json()
    assert data["totalUsers"] == 2
    assert data["studentCount"] == 1
    assert data["adminCount"] == 1
    assert data["suspendedCount"] == 0
    assert data["totalDrills"] == 0
    assert data["tierCounts"][0] == {"tier": "Warrior", "count": 2}


def test_audit_logs_and_export(client, fake_db):
    admin = add_admin(fake_db)
    fake_db.tables["audit_log"] = [{
        "log_id": "l1", "admin_user_id": ADMIN_ID, "admin_email": "admin@example.com",
        "action": "RULES_UPDATED", "details": "x", "severity": "info", "created_at": "2026-11-01",
    }]
    logs = client.get("/api/admin/audit-logs", headers=auth(admin)).json()
    assert logs[0]["action"] == "RULES_UPDATED"

    export = client.get("/api/admin/audit-logs/export", headers=auth(admin))
    assert export.status_code == 200
    assert "attachment" in export.headers["content-disposition"]
    assert export.json()[0]["action"] == "RULES_UPDATED"
