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
| `FRONTEND_ORIGIN` | CORS allowlist, comma-separated (e.g. `http://localhost:5173,https://app.vercel.app`) |
| `RATE_LOGIN` / `RATE_REGISTER` / `RATE_PASSWORD` | Per-route limits, defaults `5/minute` |
| `RATE_PUBLIC_AUTH` | guest / google / admin-verify, default `20/minute` |
| `RATE_AI` | subtopic detection and drill creation, default `10/minute` |
| `RATE_DEFAULT` | everything else, default `120/minute` |
| `FORWARDED_ALLOW_IPS` | Proxy addresses uvicorn may trust for `X-Forwarded-For` |

## Database

Run these in the Supabase SQL editor, in order (the backend never runs SQL):

1. `migrations/001_schema_extensions.sql` — new columns and tables (season, subject, system_config, audit_log), fill-in-the-blank support.
2. `migrations/002_functions.sql` — `start_season` and `submit_drill` (atomic writes).
3. `migrations/003_attempt_cascade.sql` — cascade deletes so drills/subjects can be removed.
4. `migrations/004_prefs_and_autosubmit.sql` — timer default and `auto_submitted`.
5. `migrations/005_atomic_submit_and_function_grants.sql` — conditional submit and RPC grants. **Breaking for direct RPC calls from anon/authenticated; the API uses the service key.**
6. `migrations/006_token_version.sql` — revocable sessions (`users.token_version`). Existing tokens are treated as version 0, so nobody is logged out by running it.

## Run

```powershell
cd C:\academiu-web\backend
venv\Scripts\activate
uvicorn app.main:app --reload
```

- API: http://127.0.0.1:8000/api
- Docs: http://127.0.0.1:8000/docs
- Health: http://127.0.0.1:8000/api/health
- Database health: http://127.0.0.1:8000/api/health/db

## Deploy on Render

Start command (the proxy flags are required so the rate limiter sees the real client IP):

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="$FORWARDED_ALLOW_IPS"
```

Set `FORWARDED_ALLOW_IPS=*` on Render: the service is only reachable through Render's
proxy, and Render does not publish stable proxy IPs. Locally keep `127.0.0.1`.

`FRONTEND_ORIGIN` may be a comma-separated list, so a Vercel preview can be added
without a code change.

## Alerts

Environment variables:

| Variable | Where | Purpose |
|---|---|---|
| `SENTRY_DSN` | backend | Leave empty to disable Sentry |
| `ENVIRONMENT` | backend | `production` / `development` tag |
| `RELEASE` | backend | git SHA or version tag |
| `VITE_SENTRY_DSN` | frontend build | Same project DSN (public) |
| `VITE_ENVIRONMENT` / `VITE_RELEASE` | frontend build | Mirrors, because Vite only exposes `VITE_*` |

Sentry behaviour: expected 4xx (`400, 401, 403, 404, 409, 422, 429`) are dropped;
only unhandled exceptions and 5xx are sent. Request bodies, cookies, the
`Authorization` header and user emails are stripped. AI provider failures are
tagged `ai_failure` and reported at most once per minute. Frontend initialises
in production builds only.

Send a test event (do not add a route for this):

```bash
python -c "import os, sentry_sdk; sentry_sdk.init(dsn=os.environ['SENTRY_DSN']); sentry_sdk.capture_message('ClutchUp Sentry test'); sentry_sdk.flush()"
```

Create by hand:

- Sentry alert rule: “First seen / regressed **error** event” → email or Slack.
- Sentry alert rule: issue tag `ai_failure` → email (catches Gemini quota).
- Sentry alert rule: “Event count > 5 in 5 minutes” for the backend project.
- UptimeRobot monitor 1: `GET https://<api>/api/health`, 1-minute interval, keyword `ok`.
- UptimeRobot monitor 2: `GET https://<api>/api/health/db`, 5-minute interval, HTTP 200.
- Render: enable “Notify on deploy failure” and keep the health check path `/api/health`.

## Tests

```powershell
pytest
```

Tests use an in-memory fake database and mocked AI/Google calls — no keys or network. The limiter is disabled for the suite and enabled only in the security tests.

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
