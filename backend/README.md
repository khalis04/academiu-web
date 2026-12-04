# Academiu backend

FastAPI backend for the Academiu frontend. The full product requirements are in `docs/Academiu_Backend_PRD.md`; the API reference is in `docs/api.md`.

## Setup (Windows PowerShell)

```powershell
cd C:\academiu-web\backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

Fill `.env` with real values. It is gitignored and must never be committed.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` / `SUPABASE_KEY` | Supabase project URL and **service_role** key |
| `JWT_SECRET` | Token signing (`python -c "import secrets;print(secrets.token_hex(32))"`) |
| `GOOGLE_CLIENT_ID` | Google ID-token verification |
| `GEMINI_API_KEY` / `AI_PROVIDER` / `AI_MODEL` | AI question generation; `AI_MODELS` (optional) lists extra fallbacks tried when a model is busy |
| `FRONTEND_ORIGIN` | CORS allowlist, e.g. `http://localhost:5173` |

## Database

Run these in the Supabase SQL editor, in order (the backend never runs SQL):

1. `migrations/001_schema_extensions.sql` — new columns and tables (season, subject, system_config, audit_log), fill-in-the-blank support.
2. `migrations/002_functions.sql` — `start_season` and `submit_drill` (atomic writes).
3. `migrations/003_attempt_cascade.sql` — cascade deletes so drills/subjects can be removed.

## Run

```powershell
cd C:\academiu-web\backend
venv\Scripts\activate
uvicorn app.main:app --reload
```

- API: http://127.0.0.1:8000/api
- Docs: http://127.0.0.1:8000/docs
- Health: http://127.0.0.1:8000/api/health

## Tests

```powershell
pytest
```

Tests use an in-memory fake database and mocked AI/Google calls — no keys or network. Rate limits are on by default (auth 5/min, AI 10/min per IP).

## Layout

```
app/
  main.py        app, CORS, error format, rate-limit wiring
  config.py      environment variables
  db.py          Supabase client (lazy)
  security.py    JWT, bcrypt, auth dependencies
  scoring.py     stars, streaks, tiers, grading
  ai.py          file text extraction + Gemini calls
  audit.py       audit_log writes
  ratelimit.py   slowapi limiter
  schemas.py     Pydantic models (camelCase)
  routers/       auth, me, config, seasons, subjects, subtopics, drills,
                 weaknesses, reports, admin
migrations/      001..003 SQL (run by the owner)
docs/            PRD.md, api.md
tests/           pytest suite
```
