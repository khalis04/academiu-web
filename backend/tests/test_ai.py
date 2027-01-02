import pytest
from fastapi import HTTPException
from google.genai import errors

from app import ai


class FakeModels:
    def __init__(self, failures=None, text="ok"):
        self.failures = {k: list(v) for k, v in (failures or {}).items()}
        self.calls = []
        self.text = text

    def generate_content(self, model, contents):
        self.calls.append(model)
        codes = self.failures.get(model)
        if codes:
            code = codes.pop(0)
            raise errors.APIError(code, {"error": {"code": code, "message": "boom", "status": "X"}})
        return type("R", (), {"text": self.text})()


@pytest.fixture(autouse=True)
def clean_state(monkeypatch):
    ai._busy_until.clear()
    ai._unavailable.clear()
    monkeypatch.setenv("AI_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    monkeypatch.setenv("AI_MODEL", "m")
    monkeypatch.delenv("AI_MODELS", raising=False)
    yield
    ai._busy_until.clear()
    ai._unavailable.clear()


def run_ask(monkeypatch, failures=None, text="ok"):
    models = FakeModels(failures, text)
    fake = type("C", (), {"__init__": lambda self, **kwargs: None, "models": models})
    monkeypatch.setattr(ai.genai, "Client", fake)
    return models


def test_uses_first_model_when_healthy(monkeypatch):
    models = run_ask(monkeypatch)
    assert ai._ask("p") == "ok"
    assert models.calls == ["m"]


def test_busy_model_falls_back_to_next(monkeypatch):
    models = run_ask(monkeypatch, {"m": [503]})
    assert ai._ask("p") == "ok"
    assert models.calls == ["m", ai.DEFAULT_MODELS[0]]


def test_busy_model_is_skipped_while_cooling_down(monkeypatch):
    models = run_ask(monkeypatch, {"m": [503]})
    assert ai._ask("p") == "ok"
    models.calls.clear()
    assert ai._ask("p") == "ok"
    assert models.calls == [ai.DEFAULT_MODELS[0]]


def test_gone_model_is_skipped_from_then_on(monkeypatch):
    models = run_ask(monkeypatch, {"m": [404]})
    assert ai._ask("p") == "ok"
    models.calls.clear()
    assert ai._ask("p") == "ok"
    assert "m" not in models.calls


def test_all_models_busy_returns_503(monkeypatch):
    monkeypatch.setenv("AI_MODELS", "n")
    monkeypatch.setattr(ai, "DEFAULT_MODELS", ())
    models = run_ask(monkeypatch, {"m": [503], "n": [429]})
    with pytest.raises(HTTPException) as exc:
        ai._ask("p")
    assert exc.value.status_code == 503
    assert exc.value.detail == "The AI is busy, try again in a minute"
    assert models.calls == ["m", "n"]


def test_hard_error_fails_fast_with_502(monkeypatch):
    models = run_ask(monkeypatch, {"m": [400]})
    with pytest.raises(HTTPException) as exc:
        ai._ask("p")
    assert exc.value.status_code == 502
    assert models.calls == ["m"]


def test_empty_text_tries_next_model(monkeypatch):
    models = run_ask(monkeypatch, text="")
    with pytest.raises(HTTPException) as exc:
        ai._ask("p")
    assert exc.value.status_code == 503
    assert models.calls[0] == "m"


QUESTION = {
    "question": "2 + 2?",
    "options": ["1", "2", "3", "4"],
    "correct_answer": "D",
    "explanation": "Basic addition.",
    "skill_tested": "calculation",
}


def test_generate_questions_accepts_bare_list(monkeypatch):
    run_ask(monkeypatch, text='[{"question": "2 + 2?", "options": ["1", "2", "3", "4"], "correctAnswer": "D", "explanation": "Basic addition.", "skillTested": "calculation"}]')
    out = ai.generate_questions("material", "Math", "Addition", "MCQ", 1)
    assert out == [QUESTION]


def test_generate_questions_rejects_malformed_shape_with_502(monkeypatch):
    run_ask(monkeypatch, text='[{"question": "2 + 2?"}]')
    with pytest.raises(HTTPException) as exc:
        ai.generate_questions("material", "Math", "Addition", "MCQ", 1)
    assert exc.value.status_code == 502
