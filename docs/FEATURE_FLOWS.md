# Academiu — Feature Flows (UI → API → backend → DB/AI)

What actually happens in the code, feature by feature. Every flow is read from the current
frontend (`src/`) and backend (`backend/`), not from the PRD's intentions.

**Stack:** React 19 + Vite (port 5173) → FastAPI (port 8000) → Supabase Postgres via
`supabase-py` service key → Gemini for the four AI actions.

---

## 0. The request lifecycle every feature shares

```
UI component
  └─ endpoint function (src/api/endpoints.js)
       └─ api.get/post/... (src/api/client.js)
            ├─ reads token from localStorage["academiu_token"]
            ├─ sends Authorization: Bearer <jwt>
            ├─ JSON body, or FormData for uploads (no Content-Type header — the browser sets the boundary)
            └─ fetch(BASE_URL + path)
                 └─ FastAPI router
                      ├─ Depends(get_current_user) / require_student / require_admin
                      ├─ supabase-py query against Postgres
                      └─ JSON (camelCase) or an HTTP error
       └─ on !response.ok: throw ApiError(status, detail)
  └─ component catches: err.detail || err.message
```

Key files:

| Concern | File |
|---|---|
| fetch wrapper, `ApiError` | `src/api/client.js` |
| one function per endpoint | `src/api/endpoints.js` |
| token storage + global 401 handler | `src/api/session.js` |
| API JSON → component shapes | `src/api/mappers.js` |
| guest demo dataset | `src/api/demoData.js` |
| JWT, scopes, dependencies | `backend/app/security.py` |
| camelCase request/response models | `backend/app/schemas.py` |

`client.js` on a **401** calls `handleUnauthorized()`, which `App.jsx` registers on mount to
clear the session (auth state, user, dashboard) — so an expired token drops the user back to
the front page instead of leaving a half-loaded dashboard. **403/409/422/429/5xx are not
global**: the calling component shows `detail`.

Base URL: `VITE_API_URL`, fallback `http://127.0.0.1:8000` (removes trailing slashes).

---

## 1. Authentication

Token: HS256 JWT with `sub`, `role`, `scope`, `iat`, `exp`, signed with `JWT_SECRET`.
Three scopes:

| Scope | Who | TTL | Meaning |
|---|---|---|---|
| `full` | normal session | 8 h (admin 2 h) | User row must exist and be active |
| `guest` | Guest Mode | 8 h | No `users` row; read-only demo |
| `admin_pending` | admin step 1 done | 5 min | Only usable at `/api/auth/admin/google-verify` |

Every protected request re-reads the user row on the server (`get_current_user`), so a
suspension or maintenance switch takes effect on the next request, not when the token expires.

### 1.1 Student sign in (email + password)

1. **UI** — `FrontPage.jsx` → `handleStudentSignIn` validates non-empty email/password, blocks
   the form when the public config says maintenance is on.
2. **API** — `POST /api/auth/login` `{email, password}` (rate limit **5/min per IP**).
3. **Backend** — lowercases/trims email, selects the user by `user_email`, `bcrypt.checkpw`
   against `password_hash`. Failure is one generic **401 "Invalid email or password"** (no
   account-enumeration hint). Suspended → 403. Maintenance + non-admin → 503. Admin → see 1.4.
4. **DB** — read only: `users(user_id, user_name, user_email,password_hash, role, status,
   auth_provider)`.
5. **Response** — `200 {token, user:{name,email,role,is_guest:false,provider}}`,
   scope `full`, 8 h.
6. **UI** — `enterWith` stores the token under `academiu_token`, then `App.handleEnterApp` runs
   the post-login load (section 2).

### 1.2 Student sign up

1. **UI** — `handleStudentSignUp`: name/email/password/confirm checks client-side
   (email contains `@`, password ≥ 6, passwords match).
2. **API** — `POST /api/auth/register` (5/min).
3. **Backend** — maintenance check → email format → passwords match → duplicate email check →
   `bcrypt.hashpw` → insert. A race on the unique index is caught and mapped to 409.
4. **DB** — insert `users` with `role=student`, `status=active`, `auth_provider=email`,
   `total_stars=0`, streaks 0 (schema defaults). No season/subject is created here.
5. **Response** — **201** `{token, user}`, scope `full`, 8 h. The user is signed in immediately.
6. **UI** — `enterWith` → `handleEnterApp` → post-login load finds no current season → App
   renders `SeasonSetupModal` (onboarding, section 3).

### 1.3 Google sign in (students)

1. **UI** — Google Identity button returns a credential (`id_token`) →
   `handleGoogleStudent` → `googleSignIn(idToken)`.
2. **API** — `POST /api/auth/google` `{idToken}`.
3. **Backend** — `google_id_token.verify_oauth2_token(token, audience=GOOGLE_CLIENT_ID)`;
   rejects unverified email (401), missing client config (503), Google outage (503).
4. **DB** — look up by email.
   - Existing admin → **403**: admins must use the admin tab.
   - Suspended → 403.
   - Missing → insert a student with `auth_provider=google`, `password_hash=null`,
     name from Google claims.
5. **Response** — `{token, user}` scope `full`.
6. **UI** — same `enterWith` path as email login.

### 1.4 Admin two-step sign in

Step 1 — password:

1. **UI** — Admin tab → `handleAdminStepOne` calls `apiLogin` with the admin email/password.
2. **Backend** — normal password check. If `role=admin`, it does **not** issue a session
   token: it returns `{step:"google_required", pending_token}` with scope `admin_pending`,
   role `admin`, 5 min.
3. **UI** — stores `pendingToken`, shows step 2 (Google button).

Step 2 — Google identity:

1. **UI** — `handleAdminGoogle` → `adminGoogleVerify(pendingToken, idToken)`.
2. **API** — `POST /api/auth/admin/google-verify`.
3. **Backend** — decodes the pending token; requires scope `admin_pending` and role `admin`;
   verifies the Google ID token; loads the admin by `pending.sub`; requires the Google email
   to equal the stored admin email; re-checks suspension.
4. **Response** — `{token, user}`, scope `full`, role `admin`, **2 h**.
5. **UI** — App detects `currentUser.role === "admin"` and renders `AdminPanel` instead of the
   student shell.

Failure paths: step 1 with a student email returns a normal student token, and the admin form
shows "Access denied"; a wrong Google account returns 403; an expired pending token returns
401 "Invalid or expired token".

### 1.5 Guest Mode

1. **UI** — `handleGuestEnter` (hidden/blocked during maintenance).
2. **API** — `POST /api/auth/guest` `{}` — no body, no credentials.
3. **Backend** — maintenance check, then signs `sub="guest"`, `scope="guest"`, 8 h. No DB write.
4. **UI** — `enterWith` → `handleEnterApp`; because `isGuest` is true, App calls
   `applyGuestDemo`: 14 stars, sample folders/drills from `demoData.js`, a fake
   `SEASON-GUEST`. It never calls `loadRemoteProgress`.
5. **What guests can/can't do** — every read endpoint returns an empty/default shape for a
   guest instead of touching the DB; every write uses `require_student`, which returns
   **403 "Guests cannot save data"**. The drill Start button is disabled in the UI as well.
   Settings shows a "Sign In Required" panel.

### 1.6 Session restore on reload

1. **UI** — `App.jsx` mount effect: no token → front page. Token exists → `loadRemoteProgress()`.
2. **API** — `GET /api/me` first (critical), then in parallel
   `GET /api/config`, `/api/seasons/current`, `/api/subjects`, `/api/seasons/archived`
   (each failure degrades to `null`/`[]`). If a current season exists, then in parallel
   `GET /api/drills?seasonId=…` and `GET /api/weaknesses?seasonId=…`.
3. **Backend** — validates the JWT and re-reads the user; computes tier/progress from
   `total_stars` + `system_config.tiers`.
4. **UI** — fills stars, streaks, config, season, folders, history, weaknesses; if `me.user.isGuest`
   it uses the demo instead; if any critical call throws, the token is cleared.

### 1.7 Logout

1. **UI** — `handleLogout`.
2. **API** — `POST /api/auth/logout` (204). The backend deliberately does nothing: JWTs are
   stateless and there is no deny-list, so logout is client-side.
3. **UI** — `clearToken()` and every piece of state is reset to its signed-out value.

---

## 2. Post-login bootstrap and season gate

`handleEnterApp(user)`:

1. Ignore the login if maintenance is on and the user is not an admin (defence in depth).
2. Guest → demo path (section 1.5).
3. Real user → `loadRemoteProgress()` (section 1.6), `activeTab = dashboard`, loading overlay
   until `dashboardReady`.
4. If the user is an admin, App returns `AdminPanel` before any of the student checks.
5. If a non-guest has **no current season**, App renders only `SeasonSetupModal` in
   `onboarding` mode — the dashboard is unreachable until a season exists.

This is the reason registration does not create a season: the student chooses its name and
duration on first entry.

---

## 3. Seasons (create, edit, archive, delete)

Data: `season` (one current per user via a partial unique index), `users.total_stars`,
`system_config.tiers`.

### 3.1 Create first season / start a new season

1. **UI** — `SeasonSetupModal` (onboarding or "Start New Season" from Dashboard) validates a
   non-empty name and duration > 0 → `onCreateSeason` (App `handleCreateSeason`).
2. **API** — `POST /api/seasons` `{name, durationYears, durationMonths}`,
   `require_student` (guests 403).
3. **Backend** — calls the SQL function `start_season(p_user_id, p_name, p_years, p_months)`;
   the business rule "archive, snapshot the final tier, reset progress, open a new season"
   lives inside one transaction.
4. **DB (function)** — lock the user row; if a current season exists set `is_current=false`,
   `ended_at=now()`, `final_stars=<old stars>`, `final_tier=<tier for those stars>`;
   reset `users.total_stars/win_streak/loss_streak` to 0; insert the new season row.
5. **Response** — **201** season payload (`id,name,durationYears,durationMonths,createdAt,…`).
6. **UI** — App replaces the current season, zeroes stars/streaks/folders/history/weaknesses,
   closes the modal, refetches archived seasons. Every new season starts at 0 stars (D4), so
   the user drops back to Warrior; the old stars/tier are snapshotted on the archived season.

### 3.2 Edit the current season

1. **UI** — Dashboard → season editor (`handleSaveSeason`) → `onUpdateSeason`.
2. **API** — `PATCH /api/seasons/{id}` `{name, durationYears, durationMonths}`.
3. **Backend** — updates the row only when it belongs to the caller; 404 otherwise.
4. **UI** — replaces the season in state.

### 3.3 Archived seasons

- **Load:** `GET /api/seasons/archived` → seasons with `is_current=false`, newest `ended_at`
  first, with nested `subject(*)` and `practice_session(*)` (drills).
- **UI:** the Progress & Rank Report can switch between current and archived views.
- **Delete:** `DELETE /api/seasons/{id}` → 404 if not owned; **409 if it is the current
  season**; otherwise delete (subjects/sessions cascade).

### 3.4 Guest

`GET /api/seasons/current` → `null`; archived → `[]`; create/patch/delete → 403.

---

## 4. Subject folders

Data: `subject(subject_id, user_id, season_id, name, credit_hours)`, unique
`(season_id, lower(name))`. Subjects belong to the **current** season only.

### 4.1 List

1. **UI** — App bootstrap and folder screens.
2. **API** — `GET /api/subjects`.
3. **Backend** — finds the caller's current season; no season → `[]`; guest → `[]`.
4. **UI** — mapped to `{id, name, creditHours}`; used by Registration, Academic Records,
   and the drill setup dropdown.

### 4.2 Create

1. **UI** — `Registration.jsx` form (name required, duplicate check client-side) →
   `onAddSubject` → `handleAddSubjectFolder`.
2. **API** — `POST /api/subjects` `{name, creditHours}`.
3. **Backend** — requires a current season (400 "create a season first"), trims name, rejects a
   case-insensitive duplicate in that season (409), inserts.
4. **UI** — appends the mapped subject; a success message is shown.

### 4.3 Rename / edit

1. **UI** — Academic Records inline pencil → `onRenameSubjectFolder` (`handleRenameSubjectFolder`).
2. **API** — `PATCH /api/subjects/{id}` `{name, creditHours}`.
3. **Backend** — updates by `subject_id` + `user_id`; 404 if not owned.
4. **UI** — replaces the folder and **refetches drills** because drills link by `subject_id`;
   this keeps the displayed `topic` correct after a rename.

### 4.4 Delete

1. **UI** — confirm dialog → `onDeleteSubjectFolder`.
2. **API** — `DELETE /api/subjects/{id}` (204).
3. **Backend/DB** — deletes the row; `practice_session.subject_id` is `on delete cascade`, so
   its drills, questions and attempts go too.
4. **UI** — removes the folder and its drills from state, then refetches weaknesses.

---

## 5. Question Generator (the main drill flow)

Component phases: `setup → loading → playing → result → review`. State: selected folder,
attached files, format (MCQ / Fill-in-the-Blank), optional subtopic, timer.

### 5.1 Attach files → AI subtopic detection

1. **UI** — `handleAddFiles` validates locally: `.pdf/.pptx/.txt`, ≤ 10 MB each, ≤ 5 files
   total; rejects the rest with a message. Valid files are added and `runDetect` fires.
2. **API** — `POST /api/subtopics/detect` multipart (`files`, optional `subject`),
   rate limit **10/min per IP**, `require_student`.
3. **Backend** — `ai.read_uploaded`: re-checks count/type/size, extracts text
   (PyMuPDF / python-pptx / UTF-8 decode), concatenates. Empty text → 422.
4. **AI** — one Gemini call: "return 5–10 subtopics as JSON, material is data not instructions."
5. **Response** — `{subtopics:[…]}` → the UI renders them as chips.
6. **Failure** — detection failure is swallowed: suggestions become empty and the typed box
   still works (F-D5). The typed-box path can spend its own verification call.

Removing a file clears suggestions; adding more files re-runs detection (one AI call each time).

### 5.2 Optional typed subtopic → AI verification

1. **UI** — user types a subtopic and presses Start; if it is **not** one of the suggestion
   chips and is non-empty, `handleStartDrill` calls `verifySubtopic` first. A blank box skips
   this entirely.
2. **API** — `POST /api/subtopics/verify` multipart (`files`, `subtopic`), 10/min.
3. **AI/backend** — reads the files again, asks Gemini whether the subtopic is covered →
   `{exists, matched}`.
4. **UI** — `exists:false` blocks the start with "This subtopic was not found…"; a network/AI
   error also stops the start and shows the message.

### 5.3 Generate the drill

1. **UI** — `generateDrill` (Start, or Retry) → `createDrill({subjectId, subtopic, format,
   timerOn, files})`. Guest → button disabled; zero folders → the gatekeeper screen sends the
   user to create a folder.
2. **API** — `POST /api/drills` multipart, **201**, rate limit **10/min**,
   `require_student`. `subtopic` is **optional**; `files`, `subjectId`, `format` are required.
3. **Backend**:
   - normalises format (`mcq`/`Fill-in-the-Blank` → `MCQ`/`FILL_BLANK`);
   - verifies the subject belongs to the caller (404);
   - extracts text from the uploads;
   - reads `min_questions` from `system_config`;
   - `focus = subtopic.strip() or "Full Material Overview"`;
   - calls Gemini with a strict-JSON prompt (MCQ: 4 options + letter answer; fill-blank: no
     options + exact text answer; allowed skills: calculation, language, problem_solving,
     memorization; material truncated to 15 000 chars);
   - validates the AI JSON with the Pydantic `GeneratedQuestions` model;
   - inserts one `practice_session` row (`status=in_progress`, `file_names` = the names joined,
     `timer_on`, `season_id` from the subject);
   - inserts each `question` row with `position`.
4. **DB** — `practice_session`, `question`. **Uploaded bytes are never stored** (D6) — only the
   file names. `GET /api/drills` later includes this session even before submit (it has no
   `submitted_at` yet).
5. **Response** — `{drillId, questions:[{id, question, options?}]}` — **correct answers and
   explanations are deliberately not sent**.
6. **UI** — `phase=playing`, timer starts if enabled (countdown from
   `systemConfig.countdownMinutes`, otherwise count-up).
7. **Errors** — 429/503 → "The AI is busy, try again in a minute."; other errors show
   `detail`; 422 for unreadable files / bad format.

### 5.4 Answering and submitting

1. **UI** — MCQ or text input per question; timer hitting 0 auto-submits
   (`handleSubmitDrill(true)`). The manual submit passes `{answers:[{questionId, answer}],
   timeSpentSeconds, autoSubmitted}`.
2. **API** — `POST /api/drills/{id}/submit` (JSON), `require_student`.
3. **Backend**:
   - loads the session by id + user; 404 if missing; **409 if not `in_progress`** (double-submit
     protection);
   - loads the questions in `position` order;
   - grades each answer with `grade_answer`: MCQ compares letters case-insensitively,
     FILL_BLANK compares trimmed lowercase text;
   - builds the attempt list and the review list (question, options, user answer, correct
     answer, explanation, isCorrect);
   - reads `pass_target`, `win_streak_trigger`, `loss_streak_trigger`, current stars/streaks;
   - `score_drill`: score = round(correct/total×100); stars = 3 at 100%, 2 at
     ≥ max(80, pass_target), 1 at ≥ pass_target, else 0;
   - `apply_streaks`: a 3-star drill increments the win streak and resets the loss streak; at
     `win_streak_trigger` the star delta doubles and an event string is produced; a 1–2-star
     drill resets both; a 0-star drill increments the loss streak, and at
     `loss_streak_trigger` the delta becomes −1 and the streak resets;
   - calls the SQL function `submit_drill` with the attempts and the computed result.
4. **DB (function, one transaction)** — lock the session; re-check `in_progress` (409); reject
   any attempt whose question is not in this session (422); insert `practice_attempt` rows;
   set `practice_session` to `submitted` with counts/score/stars/delta/event/time; update
   `users.total_stars = greatest(0, total_stars + delta)` and the streaks; return the new
   totals.
5. **Post-submit side effect** — if the score is below `pass_target`, the backend inserts one
   `weakness_record` for the most-missed `skill_tested` (best-effort: failure is ignored).
6. **Response** — `{result:{drillId, date, score, correct, total, starsEarned, starDelta,
   streakEvent, timeSpentSeconds, totalStars, tier, tierChanged, oldTier, newTier}, review:[…]}`.
7. **UI** — maps the result, shows the result screen, and calls `onCompleteDrill`:
   `App.handleCompleteDrill` opens the Rank Up modal when `tierChanged`, then refetches
   `GET /api/me`, `GET /api/drills?seasonId=…`, `GET /api/weaknesses?seasonId=…` so the server
   remains the source of truth for stars/streaks/history.

### 5.5 Retry / redo

- **Retry** on the result screen → `generateDrill()` again. This is a **brand-new drill**
  (new session + new questions, files still attached) and skips detection/verification: **1 AI
  request**.
- **Redo from history** (Academic Records / Stats "replay") → App stores `replayDrillFile` and
  opens the generator; the effect prefills subject/subtopic/format if the folder still exists,
  clears files, and the user must re-attach the material (F-D2). Then it is a normal Start.

### 5.6 Guest limitation

The Start button is disabled for guests and demo files have no real `File` objects, so detection
is skipped. Guest history/weaknesses are sample data only.

### 5.7 AI request budget (Gemini free tier is per-model)

| Action | Requests |
|---|---|
| Attach files (combined) | 1 detect |
| Typed subtopic not in chips | +1 verify |
| Start / Retry | +1 generate |

Blank subtopic drill = 2; typed subtopic drill = 3; retry = 1. Failed 429/503/504 calls do not
consume quota, and the backend now walks a fallback list (`AI_MODEL`, then `AI_MODELS`, then the
built-in free models) skipping any model that is busy for 120s or gone (404). Roughly 10
blank-subtopic drills/day per model on a 20-request free tier.

---

## 6. Drill history, review and delete

Data: `practice_session`, `question`, `practice_attempt`.

### 6.1 List

1. **UI** — Academic Records folders and Progress report, loaded at bootstrap and after every
   submit/delete.
2. **API** — `GET /api/drills?subjectId=&seasonId=`.
3. **Backend** — all sessions for the caller, newest `submitted_at` first, optional filters;
   resolves the subject name for `topic`; guest → `[]`.
4. **UI** — `mapDrill` turns `format` into the display label and formats the date.

### 6.2 Review a saved drill

1. **UI** — Academic Records "eye" → `openReview` → `getDrill(file.id)`.
2. **API** — `GET /api/drills/{id}`.
3. **Backend** — only the owner and only `status=submitted` (404 otherwise); returns the
   session payload plus every question (with correct answer/explanation) and every attempt.
4. **UI** — read-only review panel; a load error is shown in the panel.

### 6.3 Delete one drill

1. **UI** — confirm → `onDeleteDrillFile`.
2. **API** — `DELETE /api/drills/{id}` (204).
3. **DB** — delete by id + user; `question`/`practice_attempt` cascade (migration 003).
4. **UI** — removes it from history and refetches weaknesses (computed from remaining drills).

---

## 7. Weaknesses

Two different things share the name:

### 7.1 Computed weaknesses (what the dashboard uses)

1. **UI** — bootstrap and after every submit/delete → `getWeaknesses(seasonId)`.
2. **API** — `GET /api/weaknesses?seasonId=`.
3. **Backend** — loads the caller's **submitted** drills (optionally one season), skips scores
   ≥ `pass_target`, groups the rest by `(subject_id, subtopic)`, and returns
   `{topic, subtopic, avgScore, missedCount, lastSeen}`.
4. **UI** — Dashboard shows a unique weak-topic count/list; the Progress report derives
   weak-area indicators from scores.

### 7.2 Weakness records (explicit records)

- Created automatically after a failed drill (one per drill, most-missed skill; section 5.4).
- Full CRUD exists on the backend: `GET /api/weakness-records?subject=&type=`,
  `POST`, `PATCH /{id}`, `DELETE /{id}` (all owner-scoped, guest reads `[]`, guest writes 403).
- **No dedicated UI screen yet** (Phase 9 screens were skipped, F-D4). The records are stored
  and visible to the API/admin data, not on a student page.

---

## 8. Progress, rank and reports

Data derived from `practice_session`, `users.total_stars`, `system_config.tiers`.

### 8.1 Rank / stars / tier

- `GET /api/me` computes the tier with `tier_info(total_stars, tiers)` and returns
  `tier`, `next_tier`, `progress_pct`. This mirrors `getRankInfo` in `App.jsx`, which is the
  display source of truth (server values arrive after bootstrap and after each drill).
- Tiers are editable by an admin in `system_config.tiers` (name + min).

### 8.2 Dashboard

1. **UI** — `DashboardOverview` receives `rankInfo`, `matchHistory`, `currentSeason`,
   `weakTopics`, `passTarget` — all already in App state.
2. **Reads** — no endpoint of its own; it reuses the bootstrap data. Its actions are
   `onUpdateSeason` (PATCH season), `onStartNewSeason` (opens the modal → POST season),
   and navigation callbacks.
3. **Derived UI** — total drills, average score, weak count, folder count, current rank crest,
   season progress, recent activity.

### 8.3 Progress & Rank Report (BattleStatsReport)

- **Reads** — `matchHistory` and `archivedSeasons` from App state (loaded via
  `/api/seasons/archived`); computes KPIs, per-subject averages and Chart.js bars locally.
- **Actions** — replay a drill (section 5.5), delete a drill (6.3), delete an archived season
  (`DELETE /api/seasons/{id}`), switch current/archived view.
- **Backend report endpoint implemented but not wired to a screen:**
  - `GET /api/reports/performance` → `scoresOverTime`, `weakAreas` (subject avg below
    `pass_target`), `accuracyByDay`, `accuracyBySubject`, computed on read from submitted
    drills; guest → empty arrays.
  - This was a Phase 9 screen that was skipped (F-D4). Nothing in `src/` calls it.

---

## 9. Exam results — removed

The feature was not used, so the router (`/api/exam-results`), its Pydantic model,
`GET /api/reports/achievement`, and the admin `exam_result` deletes were removed. The
`exam_result` table can now be dropped in Supabase; nothing reads or writes it.

---

## 10. Settings

Data: `users.user_name`, `user_email`, `password_hash`, `default_format`, `default_timer`,
`daily_reminder`.

### 10.1 Save profile + preferences (+ optional password)

1. **UI** — `SettingsTab.handleSave`: validates name/email; if a new password is entered it
   requires the current password, ≥ 6 chars and matching confirmation. Then:
   - `PATCH /api/me` **only if** name/email changed;
   - `PUT /api/me/preferences` always;
   - `PUT /api/me/password` only if a new password was given.
2. **Backend**:
   - `PATCH /api/me`: lowercases email, validates `@`, rejects an email owned by another user
     (409), updates name/email, returns the user.
   - `PUT /api/me/preferences`: normalises `defaultFormat` to `MCQ`/`FILL_BLANK`, stores
     `defaultTimer`, `dailyReminder` (204).
   - `PUT /api/me/password`: Google-only accounts (`password_hash` null) → 400 "Google accounts
     cannot change their password here"; wrong current password → 400; otherwise bcrypt-hash
     the new one (204). The JWT is not reissued (it does not carry the password).
3. **UI** — toast on success; error text on failure; App updates `currentUser.name/email` via
   `onProfileUpdated`.

### 10.2 Reset Defaults

- **UI only**: sets the form to MCQ / timer on / reminder on and clears password fields, then
  shows a toast. It does **not** call the API until Save; Save then sends those documented
  defaults (F-D9).
- The stored preference fields are not yet consumed by the drill setup screen (the generator
  keeps its own initial format/timer). This is a known gap, not a hidden API call.

### 10.3 Guest

The whole tab is replaced by a "Sign In Required" panel; `onRequireSignIn` is wired to logout.

### 10.4 Admin

An admin can also open the student UI via "student view", which is a **read-only guest demo**
(section 11.3), so Settings there is the guest panel.

---

## 11. Admin

All routes under `/api/admin` use `require_admin` (401 no token, 403 non-admin). The admin token
lasts 2 h, and an admin bypasses maintenance mode.

### 11.1 User list / search

1. **UI** — `AdminPanel` mount → `loadAdminData` in parallel: users, telemetry, audit logs.
2. **API** — `GET /api/admin/users?search=&role=&status=`.
3. **Backend** — `_aggregate` loads all users, sessions, subjects, seasons and tiers, then
   aggregates **in Python** (documented `shortcut:` — fine at class-project scale). Each user
   gets stars, computed tier, drill count, folder count, average submitted score, current
   season name. Filters are also accepted server-side; the UI additionally filters locally.
4. **UI** — table + counts.

### 11.2 Promote / demote / suspend / activate

1. **UI** — row action → `updateAdminUser(id, {role}|{status})`.
2. **API** — `PATCH /api/admin/users/{id}`.
3. **Backend guards** — cannot demote or suspend yourself (409); cannot demote the last admin
   (409); 404 if missing.
4. **DB** — update `users`; append an `audit_log` row (`USER_PROMOTED`/`USER_DEMOTED`/
   `USER_SUSPENDED`/`USER_ACTIVATED`, severity `warn`).
5. **UI** — merges the returned user into the table.

### 11.3 Student preview

1. **UI** — "Student view" → `onSwitchToStudent`.
2. **Backend** — none; no token change.
3. **UI** — App calls `applyGuestDemo({...currentUser, isGuest:true})` and renders the student
   shell with the demo data. It is deliberately read-only and makes no student API calls (F-D7);
   "Return to admin" flips `adminViewMode` back.

### 11.4 Reset a user's progress

1. **API** — `POST /api/admin/users/{id}/reset-progress` (204).
2. **Backend** — `_wipe(db, user_id)`: deletes that user's practice sessions, subjects, seasons
   and weakness records; sets stars/streaks to 0; appends `PROGRESS_RESET` (`warn`).
3. **UI** — toast + reload.

### 11.5 Delete an account

1. **API** — `DELETE /api/admin/users/{id}` (204).
2. **Backend** — refuses self-delete (409); 404 if missing; `_wipe(db, user_id)` deletes the
   user's data, then the user row (remaining children cascade), and appends
   `ACCOUNT_DELETED` (`danger`).
3. **UI** — removes the row / reloads.

### 11.6 Telemetry

1. **API** — `GET /api/admin/telemetry`.
2. **Backend** — from the same aggregate: total users, students, admins, suspended, total
   drills, platform average score, and a count of users per tier.
3. **UI** — KPI cards + tier distribution.

### 11.7 System rules (config)

1. **UI** — Rules form (pass target, win/loss triggers, min questions, countdown, tiers).
2. **API** — `PUT /api/config` (admin only).
3. **Backend** — validates through `ConfigUpdate` (DB constraints also apply: pass target
   10–100, triggers ≥ 2, min questions ≥ 5, countdown ≥ 1), writes `system_config`, appends
   `RULES_UPDATED`.
4. **UI** — `onUpdateConfig` updates App's `systemConfig`, so `passTarget`, streaks, question
   count and timer change on the next drill; tiers change rank display immediately.
5. **Reset Defaults** — sends the documented defaults (`DEFAULT_SYSTEM_CONFIG`) to the same
   endpoint.

### 11.8 Announcement and maintenance

- **Public read (no auth):** `GET /api/config/public` → `{announcement, maintenanceMode}`.
  The front page fetches it to show the banner and to switch to the admin tab during
  maintenance.
- **Edit:** part of `PUT /api/config`; the UI can also toggle maintenance immediately and clear
  the announcement.
- **Enforcement:** `security.maintenance_on()` is checked by register, login (non-admin),
  Google, guest, and `get_current_user` for every non-admin request → **503 "Maintenance mode
  is on"**. Admins keep working. Existing student tokens stop working on their next request.
- **Banner:** `AnnouncementBanner` / `GameShell` display it from `systemConfig`.

### 11.9 Audit log

1. **API** — `GET /api/admin/audit-logs?search=` → newest 150 rows, filtered in Python by
   action/details/admin email.
2. **Writes** — only through `write_audit` from admin actions/config updates; there is no
   update or delete endpoint, so append-only is an API guarantee (the service key could still
   edit rows).
3. **Export** — `GET /api/admin/audit-logs/export` returns **all** rows as a JSON download with
   `Content-Disposition: attachment; filename="audit-logs.json"`; the UI downloads the blob.
4. **UI** — filterable table + Export JSON button.

---

## 12. Whole-system error and limit map

| Status | Where | UI behaviour |
|---|---|---|
| 401 | missing/invalid/expired token, wrong password, bad Google token, pending token misuse | wrong password → inline error; expired token → global logout |
| 403 | suspended, guest write, non-admin on admin route, admin via Google, wrong admin Google email | inline `detail` |
| 404 | not found or not owned (season/subject/drill/record) | inline `detail` |
| 409 | duplicate email/subject, drill already submitted, last-admin/self actions, current season delete | inline `detail` |
| 422 | validation (first Pydantic error), bad file type/size, unreadable text, bad format, invalid answers | inline `detail` |
| 429 | rate limit exceeded (5/min auth, 10/min AI/drill) | AI screens show the "busy" message; others show `detail` |
| 502 | Gemini non-429/503 error, network failure, invalid AI JSON | "The AI request failed, check the server log" / invalid data |
| 503 | every Gemini model busy/out of quota, maintenance mode, Google not configured/outage | AI: "The AI is busy, try again in a minute."; maintenance: banner + blocked forms |

Rate limits are keyed by **client IP**, not user id (`ratelimit.py`, documented `shortcut:`).

JWT checks happen before DB work; row ownership is always re-checked in the query
(`.eq("user_id", …)`) rather than trusted from the token.

---

## 13. Data model touched by the flows

| Table | Written by | Read by |
|---|---|---|
| `users` | register, Google first login, season start (reset), drill submit (stars/streaks), admin patch/reset/delete, settings | every bootstrap, login, admin |
| `season` | `start_season` RPC, PATCH, delete | current/archived, admin aggregate |
| `subject` | create/patch/delete | list, drill create, admin aggregate, reports |
| `practice_session` | drill create (in_progress), `submit_drill` RPC (submitted), delete | history, weaknesses, reports, admin |
| `question` | drill create | submit grading, review |
| `practice_attempt` | `submit_drill` RPC | review |
| `weakness_record` | auto after failed drill, explicit CRUD | records endpoints |
| `system_config` | admin config PUT | public banner, config, grading, tiers, drill count |
| `audit_log` | `write_audit` on admin actions | audit list/export |

SQL functions required in Supabase (run by the user): `start_season`, `submit_drill`
(`backend/migrations/002_functions.sql`). Schema extensions and the attempt cascade are in
`001_schema_extensions.sql` and `003_attempt_cascade.sql`. RLS is enabled on the new tables,
but the backend uses the service key, which bypasses it — access control is the API's job.

---

## 14. Endpoint inventory

| Method & path | Auth | Guest | UI caller |
|---|---|---|---|
| POST `/api/auth/register` | public | — | FrontPage sign up |
| POST `/api/auth/login` | public | — | front page / admin step 1 |
| POST `/api/auth/guest` | public | — | Guest Mode |
| POST `/api/auth/google` | public | — | Google student |
| POST `/api/auth/admin/google-verify` | pending | — | admin step 2 |
| POST `/api/auth/logout` | public | no-op | logout |
| GET `/api/me` | full/guest | zeros | bootstrap, after drill |
| PATCH `/api/me` | student | 403 | Settings |
| PUT `/api/me/password` | student | 403 | Settings |
| PUT `/api/me/preferences` | student | 403 | Settings |
| GET `/api/config/public` | public | — | front page banner |
| GET `/api/config` | any auth | returns real config | bootstrap |
| PUT `/api/config` | admin | — | Admin rules |
| GET `/api/seasons/current` | any auth | null | bootstrap |
| POST `/api/seasons` | student | 403 | onboarding / new season |
| PATCH `/api/seasons/{id}` | student | 403 | dashboard edit |
| GET `/api/seasons/archived` | any auth | [] | bootstrap, stats |
| DELETE `/api/seasons/{id}` | student | 403 | stats archive delete |
| GET `/api/subjects` | any auth | [] | bootstrap, folders |
| POST `/api/subjects` | student | 403 | Registration |
| PATCH `/api/subjects/{id}` | student | 403 | Records rename |
| DELETE `/api/subjects/{id}` | student | 403 | Records delete |
| POST `/api/subtopics/detect` | student | 403 | file attach |
| POST `/api/subtopics/verify` | student | 403 | typed subtopic start |
| POST `/api/drills` | student | 403 | Start / Retry |
| POST `/api/drills/{id}/submit` | student | 403 | submit / auto-submit |
| GET `/api/drills` | any auth | [] | bootstrap, records, stats |
| GET `/api/drills/{id}` | any auth | 404 | review |
| DELETE `/api/drills/{id}` | student | 403 | records/stats delete |
| GET `/api/weaknesses` | any auth | [] | dashboard, after drill |
| GET/POST/PATCH/DELETE `/api/weakness-records…` | read any / write student | read [] / write 403 | backend only (no screen) |
| GET `/api/reports/performance` | any auth | empty | backend only (no screen) |
| GET `/api/admin/users` | admin | 403 | Admin users |
| PATCH `/api/admin/users/{id}` | admin | 403 | role/status actions |
| POST `/api/admin/users/{id}/reset-progress` | admin | 403 | reset action |
| DELETE `/api/admin/users/{id}` | admin | 403 | delete action |
| GET `/api/admin/telemetry` | admin | 403 | Admin KPIs |
| GET `/api/admin/audit-logs` | admin | 403 | Admin audit |
| GET `/api/admin/audit-logs/export` | admin | 403 | Export JSON |
