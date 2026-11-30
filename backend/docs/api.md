# Academiu API Reference

Base URL: `http://localhost:8000` · All routes are under `/api`.

## Conventions

- **Auth:** `Authorization: Bearer <token>` for everything except `register`, `login`, `guest`, `google`, `admin/google-verify`, and `GET /api/config/public`.
- **JSON:** camelCase in and out. Dates are ISO 8601 UTC strings; durations are integer seconds.
- **Ids:** UUID strings. The frontend formats dates and durations for display.
- **Errors:** `{ "detail": "message" }` with status 400, 401, 403, 404, 409, 422, 429 or 503.
- **Correct answers and explanations are never returned before a drill is submitted.**
- Guests (`POST /api/auth/guest`) can read config but cannot save anything (403).

---

## Auth

| Method | URL | Body | Response |
|---|---|---|---|
| POST | `/api/auth/register` | `{name, email, password, confirmPassword}` | `201 {token, user}` |
| POST | `/api/auth/login` | `{email, password}` | student: `{token, user}`; admin: `{step:"google_required", pendingToken}` |
| POST | `/api/auth/guest` | `{}` | `{token, user}` with `isGuest: true` |
| POST | `/api/auth/logout` | — | `204` |
| POST | `/api/auth/google` | `{idToken}` | `{token, user}` |
| POST | `/api/auth/admin/google-verify` | `{pendingToken, idToken}` | `{token, user}` |

`user` = `{name, email, role, isGuest, provider}`.

- Duplicate email on register → 409. Wrong email/password → identical 401.
- Suspended → 403 on every request. Maintenance → 503 for students, admins exempt.
- Admin needs Google verification (step 2); the verified Google email must equal the admin account email.
- Rate limit: register and login are 5/minute per IP.

## Profile

| Method | URL | Body | Response |
|---|---|---|---|
| GET | `/api/me` | — | `{user, totalStars, winStreak, lossStreak, tier, nextTier, progressPct}` |
| PATCH | `/api/me` | `{name, email}` | `{name, email, role, isGuest, provider}` (duplicate email → 409) |
| PUT | `/api/me/password` | `{currentPassword, newPassword}` | `204` (Google-only account → 400) |
| PUT | `/api/me/preferences` | `{defaultFormat, defaultTimer, dailyReminder}` | `204` |

## Config

| Method | URL | Auth | Response |
|---|---|---|---|
| GET | `/api/config/public` | none | `{announcement, maintenanceMode}` |
| GET | `/api/config` | any user | `{passTarget, winStreakTrigger, lossStreakTrigger, minQuestions, countdownMinutes, announcement, maintenanceMode, tiers:[{name,min}]}` |
| PUT | `/api/config` | admin | updated config; out-of-range rules → 422 |

## Seasons

| Method | URL | Notes |
|---|---|---|
| GET | `/api/seasons/current` | current season or `null` |
| POST | `/api/seasons` | `{name, durationYears, durationMonths}`; archives the old season and resets stars |
| PATCH | `/api/seasons/{id}` | name/duration only |
| GET | `/api/seasons/archived` | archived seasons with `subjects` and `drills` |
| DELETE | `/api/seasons/{id}` | archived only (409 on current) |

## Subjects

| Method | URL | Notes |
|---|---|---|
| GET | `/api/subjects` | subjects of the current season |
| POST | `/api/subjects` | `{name, creditHours?}`; duplicate name → 409 |
| PATCH | `/api/subjects/{id}` | rename or credit hours |
| DELETE | `/api/subjects/{id}` | also deletes the subject's drills |

## Subtopics (AI)

| Method | URL | Body | Response |
|---|---|---|---|
| POST | `/api/subtopics/detect` | multipart `files`, optional `subject` | `{subtopics: [...]}` |
| POST | `/api/subtopics/verify` | multipart `files`, `subtopic` | `{exists, matched}` |

Files must be `.pdf`, `.pptx` or `.txt`, ≤ 10 MB each, ≤ 5 per request. Rate limit 10/minute per IP.

## Drills

| Method | URL | Body | Response |
|---|---|---|---|
| POST | `/api/drills` | multipart: `subjectId`, `subtopic`, `format` (`MCQ` or `Fill-in-the-Blank`), `timerOn`, `files[]` | `{drillId, questions:[{id, question, options?}]}` — **no answers** |
| POST | `/api/drills/{id}/submit` | `{answers:[{questionId, answer}], timeSpentSeconds, autoSubmitted}` | `{result, review}` (below) |
| GET | `/api/drills` | query `subjectId`, `seasonId` | drill list |
| GET | `/api/drills/{id}` | — | submitted only: questions + answers + attempts |
| DELETE | `/api/drills/{id}` | — | `204` |

**Submit response**

```json
{
  "result": {
    "drillId": "...", "date": "...", "score": 75, "correct": 7, "total": 10,
    "starsEarned": 1, "starDelta": 1, "streakEvent": null, "timeSpentSeconds": 240,
    "totalStars": 25, "tier": "Elite", "tierChanged": false, "oldTier": "Elite", "newTier": "Elite"
  },
  "review": [
    {"questionId": "...", "question": "...", "options": ["..","..","..",".."],
     "userAnswer": "B", "correctAnswer": "B", "isCorrect": true, "explanation": "..."}
  ]
}
```

A drill can be submitted once (409). Grading is server-side (MCQ by letter, Fill-in-the-Blank by trimmed case-insensitive text). Rate limit 10/minute per IP on create.

## Weaknesses

| Method | URL | Notes |
|---|---|---|
| GET | `/api/weaknesses` | `?seasonId=`; computed `[{topic, subtopic, avgScore, missedCount, lastSeen}]` for scores below `passTarget` |
| GET | `/api/weakness-records` | `?subject=&type=` |
| POST | `/api/weakness-records` | `{subjectId or subjectName, type, validated}`; `type` ∈ calculation/language/problem_solving/memorization |
| PATCH | `/api/weakness-records/{id}` | `{type?, validated?}` |
| DELETE | `/api/weakness-records/{id}` | `204` |

## Exam results (CRUDS)

| Method | URL | Notes |
|---|---|---|
| GET | `/api/exam-results` | `?subject=&source=` |
| POST | `/api/exam-results` | `{subjectName, score, maxScore, examDate, source}`; `source` ∈ previous/system; `score ≤ maxScore` |
| PATCH | `/api/exam-results/{id}` | owner only |
| DELETE | `/api/exam-results/{id}` | `204` |

## Reports (read-only)

| Method | URL | Response |
|---|---|---|
| GET | `/api/reports/performance` | `{scoresOverTime, weakAreas, accuracyByDay, accuracyBySubject}` |
| GET | `/api/reports/achievement` | `[{subject, previousPercentage, systemPercentage, difference}]` |

## Admin (all require admin token)

| Method | URL | Notes |
|---|---|---|
| GET | `/api/admin/users` | `?search=&role=&status=`; fields include `stars, tier, drillCount, folderCount, avgScore, seasonName`. No password |
| PATCH | `/api/admin/users/{id}` | `{role?}` or `{status?}`. Cannot demote/suspend self or the last admin |
| POST | `/api/admin/users/{id}/reset-progress` | deletes seasons/subjects/drills/weaknesses + system results, zeroes stars; keeps account + previous results |
| DELETE | `/api/admin/users/{id}` | deletes the account and all its data (cannot delete self) |
| GET | `/api/admin/telemetry` | `{totalUsers, studentCount, adminCount, suspendedCount, totalDrills, platformAvg, tierCounts}` |
| GET | `/api/admin/audit-logs` | `?search=`; newest first, 150 per request |
| GET | `/api/admin/audit-logs/export` | JSON download |

Every admin action and every `PUT /api/config` writes an `audit_log` row. The log is append-only (no clear endpoint).
