"""Security regression tests: auth matrix, ownership, input limits, CORS, health."""
from uuid import uuid4

import pytest
from starlette.requests import Request

from app.main import app as fastapi_app
from app.ratelimit import client_key
from app.security import create_token

UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
UUID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
UUID_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
UUID_D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"

PUBLIC = {
    ("post", "/api/auth/register"),
    ("post", "/api/auth/login"),
    ("post", "/api/auth/guest"),
    ("post", "/api/auth/google"),
    ("post", "/api/auth/admin/google-verify"),
    ("post", "/api/auth/logout"),
    ("get", "/api/config/public"),
    ("get", "/api/health"),
    ("get", "/api/health/db"),
}


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def register(client, email=None, password="secret1"):
    email = email or f"user-{uuid4().hex[:8]}@example.com"
    response = client.post("/api/auth/register", json={
        "name": "User", "email": email,
        "password": password, "confirmPassword": password,
    })
    assert response.status_code == 201, response.text
    return response.json()["token"], email


def user_id(fake_db, email):
    return next(u["user_id"] for u in fake_db.tables["users"] if u["user_email"] == email)


def seed_owner(fake_db, owner_id):
    fake_db.tables["season"] = [{
        "season_id": UUID_A, "user_id": owner_id, "name": "S1",
        "duration_years": 0, "duration_months": 6, "is_current": True,
        "created_at": "now", "ended_at": None, "final_stars": None, "final_tier": None,
    }]
    fake_db.tables["subject"] = [{
        "subject_id": UUID_B, "user_id": owner_id, "season_id": UUID_A,
        "name": "Math", "credit_hours": 3, "created_at": "now",
    }]
    fake_db.tables["practice_session"] = [{
        "session_id": UUID_D, "user_id": owner_id, "season_id": UUID_A,
        "subject_id": UUID_B, "subtopic": "addition", "format": "MCQ",
        "file_names": "notes.txt", "timer_on": False, "status": "in_progress",
        "purpose": "practice", "session_at": "now", "submitted_at": None,
    }]
    fake_db.tables["question"] = [
        {"question_id": "q1", "user_id": owner_id, "session_id": UUID_D, "question_text": "2+2?",
         "option_a": "3", "option_b": "4", "option_c": "5", "option_d": "6",
         "correct_answer": "B", "explanation": "4", "format": "MCQ", "position": 0,
         "skill_tested": "calculation"},
        {"question_id": "q2", "user_id": owner_id, "session_id": UUID_D, "question_text": "3+3?",
         "option_a": "5", "option_b": "6", "option_c": "7", "option_d": "8",
         "correct_answer": "B", "explanation": "6", "format": "MCQ", "position": 1,
         "skill_tested": "calculation"},
    ]


def secure_path(path):
    for placeholder in ("{drill_id}", "{season_id}", "{subject_id}", "{record_id}", "{user_id}"):
        path = path.replace(placeholder, UUID_C)
    return path


def test_every_non_public_route_requires_a_token(client):
    for path, methods in fastapi_app.openapi()["paths"].items():
        for method in methods:
            if (method, path) in PUBLIC:
                continue
            response = client.request(method.upper(), secure_path(path), json={})
            assert response.status_code == 401, f"{method.upper()} {path} -> {response.status_code}"


def test_student_token_on_admin_routes_is_403(client, fake_db):
    token, _ = register(client)
    for path in ("/api/admin/users", "/api/admin/telemetry", "/api/admin/audit-logs", "/api/admin/audit-logs/export"):
        assert client.get(path, headers=auth(token)).status_code == 403


def test_expired_and_pending_tokens_are_401(client, fake_db):
    expired = create_token("someone", "student", "full", -1)
    pending = create_token("someone", "admin", "admin_pending", 300)
    assert client.get("/api/me", headers=auth(expired)).status_code == 401
    assert client.get("/api/me", headers=auth(pending)).status_code == 401


def test_ownership_isolation(client, fake_db):
    token_a, email_a = register(client, "owner@example.com")
    token_b, _ = register(client, "intruder@example.com")
    seed_owner(fake_db, user_id(fake_db, email_a))

    calls = [
        ("get", f"/api/drills/{UUID_D}"),
        ("delete", f"/api/drills/{UUID_D}"),
        ("patch", f"/api/subjects/{UUID_B}"),
        ("delete", f"/api/subjects/{UUID_B}"),
        ("patch", f"/api/seasons/{UUID_A}"),
        ("delete", f"/api/seasons/{UUID_A}"),
    ]
    for method, path in calls:
        response = client.request(method.upper(), path, json={"name": "X", "durationYears": 0, "durationMonths": 6}, headers=auth(token_b))
        assert response.status_code in (403, 404), f"{method} {path} -> {response.status_code}"
        assert response.status_code != 200


def test_duplicate_question_id_is_422(client, fake_db):
    token, email = register(client)
    seed_owner(fake_db, user_id(fake_db, email))
    response = client.post(f"/api/drills/{UUID_D}/submit", json={
        "answers": [{"questionId": "q1", "answer": "B"}, {"questionId": "q1", "answer": "B"}],
        "timeSpentSeconds": 10,
    }, headers=auth(token))
    assert response.status_code == 422


def test_submit_twice_second_is_409(client, fake_db, monkeypatch):
    token, email = register(client)
    seed_owner(fake_db, user_id(fake_db, email))

    def rpc(name, params):
        fake_db.tables["practice_session"][0]["status"] = "submitted"

        class R:
            data = [{"totalStars": 2, "winStreak": 0, "lossStreak": 0}]

            def execute(self):
                return self
        return R()

    monkeypatch.setattr(fake_db, "rpc", rpc)
    body = {"answers": [{"questionId": "q1", "answer": "B"}], "timeSpentSeconds": 10}
    assert client.post(f"/api/drills/{UUID_D}/submit", json=body, headers=auth(token)).status_code == 200
    assert client.post(f"/api/drills/{UUID_D}/submit", json=body, headers=auth(token)).status_code == 409


@pytest.mark.parametrize("payload", [
    {"answers": [{"questionId": "q1", "answer": "x" * 2001}], "timeSpentSeconds": 1},
    {"answers": [{"questionId": f"q{i}", "answer": "A"} for i in range(101)], "timeSpentSeconds": 1},
])
def test_answer_limits_are_422(client, fake_db, payload):
    token, _ = register(client)
    response = client.post(f"/api/drills/{UUID_D}/submit", json=payload, headers=auth(token))
    assert response.status_code == 422


def test_non_uuid_path_is_422_not_500(client):
    token, _ = register(client)
    assert client.get("/api/drills/not-a-uuid", headers=auth(token)).status_code == 422
    assert client.delete("/api/seasons/not-a-uuid", headers=auth(token)).status_code == 422


def test_fake_pdf_is_422(client, fake_db):
    token, email = register(client)
    seed_owner(fake_db, user_id(fake_db, email))
    response = client.post("/api/drills", data={"subjectId": UUID_B, "format": "MCQ"}, files={
        "files": ("notes.pdf", b"this is not a pdf", "application/pdf"),
    }, headers=auth(token))
    assert response.status_code == 422


def test_password_over_72_bytes_is_422(client):
    long_password = "é" * 37  # 74 UTF-8 bytes, 37 characters
    response = client.post("/api/auth/register", json={
        "name": "Long", "email": "long@example.com",
        "password": long_password, "confirmPassword": long_password,
    })
    assert response.status_code == 422

    token, _ = register(client, "changer@example.com")
    changed = client.put("/api/me/password", json={
        "currentPassword": "secret1", "newPassword": long_password,
    }, headers=auth(token))
    assert changed.status_code == 422


def test_login_is_rate_limited(client, rate_limited):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": "x@y.com", "password": "p"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "x@y.com", "password": "p"}).status_code == 429


def make_request(headers=None):
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "client": ("1.2.3.4", 1234)})


def test_key_uses_verified_user_then_ip(fake_db):
    token_a = create_token("user-a", "student", "full", 60)
    token_b = create_token("user-b", "student", "full", 60)
    key_a = client_key(make_request({"Authorization": f"Bearer {token_a}"}))
    key_b = client_key(make_request({"Authorization": f"Bearer {token_b}"}))
    assert key_a == "user:user-a"
    assert key_b == "user:user-b"
    assert key_a != key_b

    assert client_key(make_request({"Authorization": "Bearer not-a-token"})) == "1.2.3.4"
    assert client_key(make_request()) == "1.2.3.4"


def test_cors_allows_known_origin_only(client):
    from app import config

    allowed_origin = config.get("FRONTEND_ORIGIN", "http://localhost:5173").split(",")[0].strip()
    allowed = client.get("/api/health", headers={"Origin": allowed_origin})
    assert allowed.headers.get("access-control-allow-origin") == allowed_origin
    blocked = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert blocked.headers.get("access-control-allow-origin") is None


def test_health_does_not_touch_db(client, monkeypatch):
    def boom():
        raise RuntimeError("database down")

    monkeypatch.setattr("app.main.get_db", boom)
    assert client.get("/api/health").status_code == 200
    response = client.get("/api/health/db")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}


def test_password_change_revokes_old_token(client, fake_db):
    token, _ = register(client, "revoke@example.com")
    changed = client.put("/api/me/password", json={
        "currentPassword": "secret1", "newPassword": "secret2",
    }, headers=auth(token))
    assert changed.status_code == 204
    assert client.get("/api/me", headers=auth(token)).status_code == 401

    again = client.post("/api/auth/login", json={"email": "revoke@example.com", "password": "secret2"})
    assert again.status_code == 200


def test_logout_all_revokes_old_token(client):
    token, _ = register(client, "logoutall@example.com")
    assert client.post("/api/me/logout-all", headers=auth(token)).status_code == 204
    assert client.get("/api/me", headers=auth(token)).status_code == 401


def test_admin_google_message_is_generic(client, fake_db, monkeypatch):
    fake_db.tables["users"].append({
        "user_id": "11111111-1111-4111-8111-111111111111",
        "user_name": "Admin",
        "user_email": "admin@example.com",
        "password_hash": None,
        "role": "admin",
        "status": "active",
        "auth_provider": "email",
        "token_version": 0,
    })
    monkeypatch.setattr(
        "app.routers.auth.security.verify_google_token",
        lambda _token: {"email": "admin@example.com", "email_verified": True},
    )
    response = client.post("/api/auth/google", json={"idToken": "fake-token"})
    assert response.status_code == 403
    assert response.json()["detail"] == "This account cannot sign in here"
    assert "admin" not in response.json()["detail"].lower()


def test_security_headers(client):
    response = client.get("/api/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "strict-transport-security" not in response.headers


def test_hsts_only_on_https(fake_db):
    from fastapi.testclient import TestClient

    https_client = TestClient(fastapi_app, base_url="https://testserver")
    response = https_client.get("/api/health")
    assert "max-age=" in response.headers["strict-transport-security"]


def test_daily_drill_cap(client, fake_db, monkeypatch):
    monkeypatch.setenv("DAILY_DRILL_CAP", "1")
    token, email = register(client, "cap@example.com")
    seed_owner(fake_db, user_id(fake_db, email))
    response = client.post("/api/drills", data={"subjectId": UUID_B, "format": "MCQ"}, files={
        "files": ("notes.txt", b"some notes", "text/plain"),
    }, headers=auth(token))
    assert response.status_code == 429


def test_sentry_scrubber_drops_expected_errors_and_secrets():
    from fastapi import HTTPException

    from app.observability import scrub_event

    hint_404 = {"exc_info": (None, HTTPException(status_code=404, detail="nope"), None)}
    assert scrub_event({"request": {"url": "http://x/api/drills/1"}}, hint_404) is None

    event = {
        "request": {
            "url": "http://x/api/me",
            "data": {"password": "secret"},
            "cookies": {"session": "abc"},
            "headers": {"Authorization": "Bearer x", "Cookie": "a=b", "Accept": "json"},
        },
        "user": {"email": "a@b.com"},
    }
    cleaned = scrub_event(event, {"exc_info": (None, ValueError("boom"), None)})
    assert "data" not in cleaned["request"]
    assert "cookies" not in cleaned["request"]
    assert cleaned["request"]["headers"] == {"Accept": "json"}
    assert "user" not in cleaned
    assert cleaned["tags"]["route"] == "/api/me"


def test_ai_failure_reported_at_most_once_per_minute(monkeypatch):
    from app import observability

    monkeypatch.setattr(observability, "_last_ai_report", 0.0)
    times = iter([100.0, 130.0])
    monkeypatch.setattr(observability.time, "monotonic", lambda: next(times))
    calls = []
    monkeypatch.setattr(observability.sentry_sdk, "is_initialized", lambda: True)
    monkeypatch.setattr(observability.sentry_sdk, "capture_message", lambda *a, **k: calls.append((a, k)))

    observability.report_ai_failure("Gemini 429")
    observability.report_ai_failure("Gemini 429")
    assert len(calls) == 1
    assert calls[0][1]["tags"] == {"ai_failure": True}
