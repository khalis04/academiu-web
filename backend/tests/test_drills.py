MCQ_QUESTIONS = [
    {"question": "What is 2+2?", "options": ["3", "4", "5", "6"], "correct_answer": "B",
     "explanation": "2+2=4", "skill_tested": "calculation"},
    {"question": "What is 3+3?", "options": ["5", "6", "7", "8"], "correct_answer": "B",
     "explanation": "3+3=6", "skill_tested": "calculation"},
]


def register(client, email="ann@example.com"):
    return client.post("/api/auth/register", json={
        "name": "Ann", "email": email,
        "password": "secret1", "confirmPassword": "secret1",
    }).json()["token"]


def seed_subject(fake_db, user_id):
    fake_db.tables["season"] = [{
        "season_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "user_id": user_id, "name": "S1",
        "duration_years": 0, "duration_months": 6, "is_current": True,
        "created_at": "now", "ended_at": None, "final_stars": None, "final_tier": None,
    }]
    fake_db.tables["subject"] = [{
        "subject_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "user_id": user_id, "season_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "name": "Math", "credit_hours": 3, "created_at": "now",
    }]


def seed_drill(fake_db, user_id, session_id="dddddddd-dddd-4ddd-8ddd-dddddddddddd", status="in_progress"):
    fake_db.tables["practice_session"] = [{
        "session_id": session_id, "user_id": user_id, "season_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "subject_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "subtopic": "addition", "format": "MCQ",
        "file_names": "notes.txt", "timer_on": False, "status": status,
        "purpose": "practice", "session_at": "now", "submitted_at": None,
    }]
    fake_db.tables["question"] = [
        {"question_id": "q1", "user_id": user_id, "session_id": session_id, "question_text": "2+2?",
         "option_a": "3", "option_b": "4", "option_c": "5", "option_d": "6",
         "correct_answer": "B", "explanation": "4", "format": "MCQ", "position": 0, "skill_tested": "calculation"},
        {"question_id": "q2", "user_id": user_id, "session_id": session_id, "question_text": "3+3?",
         "option_a": "5", "option_b": "6", "option_c": "7", "option_d": "8",
         "correct_answer": "B", "explanation": "6", "format": "MCQ", "position": 1, "skill_tested": "calculation"},
    ]


def test_create_drill_hides_answers(client, fake_db, monkeypatch):
    token = register(client)
    seed_subject(fake_db, fake_db.tables["users"][0]["user_id"])
    monkeypatch.setattr("app.ai.generate_questions", lambda *a, **k: MCQ_QUESTIONS)

    response = client.post("/api/drills", data={
        "subjectId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "subtopic": "addition", "format": "MCQ", "timerOn": "false",
    }, files={"files": ("notes.txt", b"two plus two", "text/plain")},
        headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 201
    body = response.json()
    assert body["drillId"]
    assert len(body["questions"]) == 2
    assert "correctAnswer" not in body["questions"][0]
    assert body["questions"][0]["options"] == ["3", "4", "5", "6"]


def test_create_drill_without_subtopic(client, fake_db, monkeypatch):
    token = register(client)
    seed_subject(fake_db, fake_db.tables["users"][0]["user_id"])
    monkeypatch.setattr("app.ai.generate_questions", lambda *a, **k: MCQ_QUESTIONS)

    response = client.post("/api/drills", data={
        "subjectId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "subtopic": "", "format": "MCQ", "timerOn": "false",
    }, files={"files": ("notes.txt", b"two plus two", "text/plain")},
        headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 201, response.text
    assert fake_db.tables["practice_session"][0]["subtopic"] == "Full Material Overview"


def test_create_drill_subject_not_owned(client, fake_db, monkeypatch):
    token = register(client)
    seed_subject(fake_db, "someone-else")
    monkeypatch.setattr("app.ai.generate_questions", lambda *a, **k: MCQ_QUESTIONS)

    response = client.post("/api/drills", data={
        "subjectId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "subtopic": "addition", "format": "MCQ",
    }, files={"files": ("notes.txt", b"text", "text/plain")},
        headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 404


def test_submit_drill_grades_and_calls_rpc(client, fake_db, monkeypatch):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid)

    captured = {}

    def fake_rpc(name, params):
        captured["name"] = name
        captured["params"] = params

        class R:
            data = [{"totalStars": 1, "winStreak": 0, "lossStreak": 1}]

            def execute(self):
                return self
        return R()

    monkeypatch.setattr(fake_db, "rpc", fake_rpc)

    response = client.post("/api/drills/dddddddd-dddd-4ddd-8ddd-dddddddddddd/submit", json={
        "answers": [{"questionId": "q1", "answer": "B"}, {"questionId": "q2", "answer": "A"}],
        "timeSpentSeconds": 120,
        "autoSubmitted": True,
    }, headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    result = response.json()["result"]
    assert result["correct"] == 1
    assert result["total"] == 2
    assert result["score"] == 50
    assert result["starsEarned"] == 0

    review = response.json()["review"]
    assert review[0]["correctAnswer"] == "B" and review[0]["isCorrect"] is True
    assert review[1]["isCorrect"] is False

    assert captured["name"] == "submit_drill"
    assert len(captured["params"]["p_attempts"]) == 2
    assert captured["params"]["p_result"]["correctCount"] == 1
    assert captured["params"]["p_result"]["autoSubmitted"] is True
    assert fake_db.tables["practice_session"][0]["auto_submitted"] is True

    # below passTarget (50% < 60) -> a weakness record is written for the failing skill
    assert fake_db.tables["weakness_record"][0]["type"] == "calculation"
    assert fake_db.tables["weakness_record"][0]["subject_name"] == "Math"


def test_submit_drill_prefers_redeemed_answers_over_lock(client, fake_db, monkeypatch):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid)
    fake_db.tables["drill_answer_lock"] = [
        {
            "session_id": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            "question_id": "q2",
            "student_answer": "A",
            "is_correct": False,
        }
    ]

    def fake_rpc(name, params):
        class R:
            data = [{"totalStars": 3, "winStreak": 1, "lossStreak": 0}]

            def execute(self):
                return self
        return R()

    monkeypatch.setattr(fake_db, "rpc", fake_rpc)

    response = client.post(
        "/api/drills/dddddddd-dddd-4ddd-8ddd-dddddddddddd/submit",
        json={
            "answers": [
                {"questionId": "q1", "answer": "B"},
                {"questionId": "q2", "answer": "B"},
            ],
            "timeSpentSeconds": 90,
            "autoSubmitted": False,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    result = response.json()["result"]
    assert result["correct"] == 2
    assert result["score"] == 100


def test_submit_already_submitted(client, fake_db):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid, status="submitted")

    response = client.post("/api/drills/dddddddd-dddd-4ddd-8ddd-dddddddddddd/submit", json={
        "answers": [], "timeSpentSeconds": 0,
    }, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 409


def test_list_drills_maps_topic(client, fake_db):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid)

    response = client.get("/api/drills", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()[0]["topic"] == "Math"


def test_get_drill_requires_submitted(client, fake_db):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid)  # in_progress

    assert client.get("/api/drills/dddddddd-dddd-4ddd-8ddd-dddddddddddd", headers={"Authorization": f"Bearer {token}"}).status_code == 404


def test_delete_drill_owner_only(client, fake_db):
    token = register(client)
    uid = fake_db.tables["users"][0]["user_id"]
    seed_subject(fake_db, uid)
    seed_drill(fake_db, uid)

    assert client.delete("/api/drills/dddddddd-dddd-4ddd-8ddd-dddddddddddd", headers={"Authorization": f"Bearer {token}"}).status_code == 204
    assert fake_db.tables["practice_session"] == []