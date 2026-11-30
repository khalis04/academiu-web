# Academiu GUI (Frontend) — Implementation Inventory

| Item | Detail |
|---|---|
| Branch | `feature/backend` |
| Commit | `447346f` — "Add static lobby background and translucent dashboard cards" |
| Baseline | Audit target commit `17a9fca` |
| Changes since `17a9fca` | `git diff --stat 17a9fca..HEAD -- src/` → `public/lobby-bg.jpg` (new, 2.5 MB), `src/components/DashboardOverview.jsx` (51 lines changed), `src/components/LobbyBackground.jsx` (new, 51 lines). No auth, data or business-logic changes since the audit. |
| Method | Read-only. Every file under `src/`, `public/`, `index.html`, `package.json`, configs read at commit `447346f`. No `.env` read, no build/install run, nothing edited. |

Status codes used: **WORKING** (works with local data only) · **HARDCODED** (fake/fixed data) · **NO-OP** (does nothing or toast only) · **BROKEN** (bug, e.g. wrong handler) · **PARTIAL** (works for some cases).

---

## 1. Overview

### 1.1 App structure

- Entry: `index.html` → `src/main.jsx` renders `<App/>` (React 19, StrictMode). CSS: `index.css`, `game-theme.css`, `game-fit.css`, `App.css`.
- **No router.** Navigation is state-based: `App.jsx` holds `activeTab` (`dashboard | registration | generator | records | stats | settings`) plus a manual `tabHistory` back-stack (`navigateToTab`, `handleGoBack`, App.jsx:669–687).
- Shell: `GameShell.jsx` (top HUD: back, logo, guest badge, admin preview button, user chip, logout; bottom dock with 6 tab buttons).
- Dependencies (`package.json`): `react`, `react-dom`, `lucide-react` (icons), `chart.js` + `react-chartjs-2` (bar charts). Tailwind 4 via PostCSS.

### 1.2 Components

| Component | Purpose |
|---|---|
| `App.jsx` | Orchestrator: auth state, tab routing, all shared data + handlers, season logic, streak/star logic, logo & `RankCrest` exports |
| `FrontPage.jsx` | Landing + authentication portal (sign in, sign up, admin 2-step, fake Google modal, guest) |
| `GameShell.jsx` | HUD + bottom navigation dock + announcement banner slot |
| `AnnouncementBanner.jsx` | Pennant banner (announcement / maintenance), `role="status"` |
| `LobbyBackground.jsx` | NEW: static lobby background image with navy fallback (dashboard only) |
| `DashboardOverview.jsx` | Lobby: profile, season editor, rank progress, weak topics, stats, Battle button, ladder modal |
| `Registration.jsx` | Subject-folder create/delete |
| `QuestionGenerator.jsx` | Drill engine: setup, fake loading, playing, result + review |
| `AcademicRecords.jsx` | Vault: folder grid, folder detail, drill replay/delete, rename/delete folders |
| `BattleStatsReport.jsx` | Progress & Rank report: KPIs, subject bar chart, drill records, archives |
| `SettingsTab.jsx` | Profile / match defaults / security (mostly non-functional) |
| `AdminPanel.jsx` | Admin control plane: telemetry, users, rule engine, banner/maintenance, audit log |
| `SeasonSetupModal.jsx` | Onboarding + "start new season" modal |
| `RankUpModal.jsx` | Rank-up celebration modal (display only) |

### 1.3 Roles

| Role | Entry | Can see/do |
|---|---|---|
| Guest | FrontPage "Try Guest Mode" | Dashboard, folders (empty), drills, records, report; temporary "Guest Session"; 14 stars; **nothing persisted** (`saveAll` skips guests); Settings locked (sign-in prompt) |
| Student | Sign up / sign in / fake Google | Everything except admin; progress persisted in localStorage per email; onboarding season required before the shell |
| Admin | Admin tab (email+password+fake Google) | `AdminPanel` (5 tabs) **or** "Student Preview" (switch to the normal shell with an "Admin Portal" return button) |

### 1.4 Data sources

- `localStorage` keys: `academiu_registered_accounts` (accounts incl. plain-text passwords), `academiu_active_user` (session), `academiu_progress_<email>` (per-user progress blob), `academiu_system_config` (rules/tiers/banner), `academiu_admin_audit_logs` (admin audit log).
- Hardcoded: `DEFAULT_SYSTEM_CONFIG` (App.jsx:120–137), `DEFAULT_SUBJECT_FOLDERS` (App.jsx:197–202), `DEFAULT_DRILL_FILES` (App.jsx:204–268, 3 sample drills), `DEFAULT_ADMIN_ACCOUNT` (FrontPage.jsx:27–34), `buildDrillQuestions` (QuestionGenerator.jsx:36–191, 10 MCQ + 10 fill-in-the-blank).
- No `fetch`, `axios` or WebSocket anywhere — **the app has no network layer**.

---

## 2. Screen-by-screen inventory

### 2.1 FrontPage (auth portal) — `FrontPage.jsx`

Reached: app start when `!isAuthenticated`.

| Action | Handler | Data / behaviour | Status |
|---|---|---|---|
| Sign In | `handleStudentSignIn` (128) | Checks `academiu_registered_accounts`; blocks maintenance, empty fields, unknown email, admin email, suspended, google-only; plain-text password compare; `onEnterApp` | WORKING (local) |
| Sign Up | `handleStudentSignUp` (181) | Validates name, email contains `@`, password ≥ 6, password match, duplicate email; saves account (plain-text password) | WORKING (local) |
| Admin step 1 | `handleAdminStepOne` (241) | Email+password from localStorage; moves to step 2 | WORKING (local) |
| Admin step 2 (Google verify) | `handleCompleteGoogleAuth` (`admin-verify`, 297) | **FAKE** — modal asks the admin to *type the same email again*; no OAuth, no token. Matches `pendingAdmin.email` | HARDCODED (fake second factor) |
| Google sign in/up | `openGoogleModal` + `handleCompleteGoogleAuth` (321–376) | **FAKE** — typed email only; sign-in requires an existing account, sign-up creates one with empty password | HARDCODED |
| Guest mode | `handleGuestEnter` (378) | `onEnterApp` with `isGuest: true`; blocked in maintenance | WORKING |
| Mode switch, show password, close modal | — | local state only | WORKING |

Data shown: hero copy, 3 rule cards (from `systemConfig`), 7-tier preview (hardcoded names), maintenance lock notice, inline error/info banners. Loading state: none inside this screen (App shows the transition screen). Empty/error states: inline error `<div>` only.

**Validation:** as above. **Errors:** inline banners (rose/emerald).

### 2.2 App loading screen — `App.jsx` (710–739)

Fake 1.8 s progress bar (`loadingProgress` 15→65→100) while entering. Cosmetic only. WORKING.

### 2.3 SeasonSetupModal — `SeasonSetupModal.jsx`

Reached: after sign in/up when `!currentSeason` (onboarding, no close button), or from Dashboard "New Season" (new-season mode, closable).

| Action | Handler | Data / behaviour |
|---|---|---|
| Create season | `handleSubmit` → `onCreateSeason` = `handleCreateSeason` (App.jsx:472) | New season with `id: SEASON-<Date.now()>`, archives current (sets `endedAt`, `finalStars`, `finalTier`, snapshots `registeredSubjects` + `matchHistory`), resets stars/streaks/folders/history |

Validation: name non-empty, duration years ≥ 0 / months ≥ 0 and sum > 0 (`canSubmit`, line 19). Errors: submit disabled + hint text. Status: WORKING (local). Data: component state only.

### 2.4 Dashboard — `DashboardOverview.jsx`

Reached: default tab. Data: props from App (`user`, `rankInfo`, `matchHistory`, `currentSeason`, `systemConfig` indirectly).

| Action | Handler |
|---|---|
| Edit season (pencil) | `openSeasonEditor` / `handleSaveSeason` → `onUpdateSeason` = `handleUpdateSeason` (App.jsx:526; rejects empty name or 0y+0m) |
| View ladder (3 buttons) | `setShowLadderModal(true)` — local modal listing all tiers with Current/Unlocked/Locked states |
| Settings button | `onNavigate('settings')` |
| Quick Access: Subject Folders / Records Vault | `onNavigate('registration' | 'records')` |
| Weak topics → Report | `onNavigate('stats')` |
| Rank Report / New Season (or Quick Practice for guests) | `onNavigate('stats')` / `onStartNewSeason` / `onNavigate('generator')` |
| Drills Played, Avg Accuracy cards | `onNavigate('stats')` |
| BATTLE button | `onNavigate('generator')` |

Stats: `totalDrills`, `avgScore`, `weakDrills = score < 60` (**hardcoded 60**, line 48; ignores `systemConfig.passTarget`), `uniqueWeakTopics` (topic names only, capped at 4 chips + "+N more"). Empty states: "All completed topics are above 60%!" and chart-empty states elsewhere. Status: WORKING (local); weak-topic threshold PARTIAL (hardcoded 60).

### 2.5 Registration (Subject Folders) — `Registration.jsx`

Reached: dock "Folders" / dashboard quick access.

| Action | Handler |
|---|---|
| Add folder | `handleSubmit` → `onAddSubject` = `handleAddSubjectFolder` (App.jsx:548; id `SUB-<Date.now()>`, **no creditHours**) |
| Delete folder | `handleDelete` (confirm dialog) → `onDeleteSubject` = `handleDeleteSubjectFolder` (App.jsx:558; also removes drills whose topic matches the folder name) |

Validation: empty name, duplicate (case-insensitive) → inline error; success toast auto-clears (2.5 s). Empty state: "No Subject Folders Yet". Status: WORKING (local).

### 2.6 QuestionGenerator (drill engine) — `QuestionGenerator.jsx`

Reached: dock "Arena", Battle button, records "New Drill"/"Redo". Phases: `setup | loading | playing | result | review`.

Setup actions: subject select (from folders), subtopic text, format toggle (MCQ/Fill-in-the-Blank), timer toggle (5m countdown / count up), file attach/remove (`handleAddFiles` — **only file names are kept, contents never read**), Cancel, Start (disabled until subject + ≥1 file).

| Action | Handler | Behaviour |
|---|---|---|
| Start drill | `handleStartDrill` (335) | Reuses saved questions on redo if unchanged, else `buildDrillQuestions` — **10 hardcoded questions** per format, generic templates with subject/subtopic substituted |
| Loading | effect (261) | Fake 6.5 s staged progress (8→28→56→84→100) |
| Timer | effects (292–313) | `COUNTDOWN_LIMIT = 300` s (line 27, hardcoded — ignores `systemConfig.countdownMinutes`); auto-submit at 0 |
| Answer MCQ | option button | stores `userAnswers[q.id]` |
| Answer fill-blank | text input | case-insensitive compare at submit |
| Previous/Next/Submit | — | submit on last question |
| Finish | `handleFinishDrill` (368) | Local grading: `percentage = round(correct/total*100)`; stars 100→3, ≥80→2, ≥60→1, else 0 (**60/80 hardcoded, passTarget ignored**); record with `timeSpent` "mm:ss", note text; `onCompleteDrill` = `handleCompleteDrill` (App.jsx:592) applies streak rules and returns enriched record |
| Retry / Next Drill / Review Answers / Records | 414–425, 1022–1051 | retry re-runs loading; review shows per-question breakdown from the local `questions` array |

Empty state: gatekeeper "No Subject Folders". Errors: inline `formError`. Loading state: full fake loader. Status: WORKING (local data) with HARDCODED questions; upload is PARTIAL (names only, no parsing/AI); timer duration PARTIAL (hardcoded 300 s).

### 2.7 AcademicRecords (vault) — `AcademicRecords.jsx`

Reached: dock "Records". Data: `registeredSubjects` + `matchHistory` props.

| Action | Handler | Notes |
|---|---|---|
| Open folder | click card → `setOpenFolderId` | folder detail view |
| Rename folder | `saveEdit` → `onRenameSubjectFolder` | **BROKEN** — App.jsx:831 wires this to `handleDeleteSubjectFolder`, so renaming **deletes the folder and its drills**. `handleRenameSubjectFolder` (App.jsx:572) is never called |
| Delete folder | `confirmDeleteFolder` → `onDeleteSubjectFolder` | confirm dialog |
| Redo drill | `onReplayDrillFile` → App `handleReplaySavedFile` → generator in redo mode | WORKING |
| Delete drill | `onDeleteDrillFile` → `handleDeleteDrillFile` | no confirm |
| New Drill / Start First Drill | `onNavigate('generator')` | |

Displays: avg score per folder, saved files, weak subtopics (<60 hardcoded, lines 27–28), folder cards with `creditHours` (**undefined** — never set anywhere; shows "undefined Credits"), drill rows (score, stars, timeSpent, correct/total, date, format, fileName). Empty states for vault and folders. Status: WORKING (local) but rename BROKEN and creditHours PARTIAL.

### 2.8 BattleStatsReport (Progress & Rank Report) — `BattleStatsReport.jsx`

Reached: dock "Report". Data: `rankInfo`, `matchHistory`, `currentSeason`, `archivedSeasons`.

| Action | Handler |
|---|---|
| Current/Archives switch | `setViewMode` |
| All/Weak filter | `setHistoryFilter` (`< 60` hardcoded) |
| Replay / delete record | `onReplayDrillFile` / `onDeleteDrillFile` |
| Delete archived season | `handleDeleteArchive` (confirm) → `onDeleteArchivedSeason` |
| Start First Drill (empty state) | `onNavigate('generator')` |

Displays: KPI strip (current stars, drills played, avg accuracy, weak count), subject mastery bar chart (chart.js; ≥60 green-gold else red — 60 hardcoded), drill records list, archived seasons with final tier/stars, folders and drill lists. Empty states present. Status: WORKING (local).

### 2.9 SettingsTab — `SettingsTab.jsx`

Reached: dock "Settings". Guest variant: lock screen with Sign In / Back to Lobby.

| Action | Handler | Status |
|---|---|---|
| Save Changes | `handleSave` (56) | **NO-OP** — shows "Saved" toast for 3 s; nothing persisted |
| Reset | `handleReset` (62) | **NO-OP** — resets local state + toast only |
| Username/email inputs | local state | editable, discarded on save |
| New/Confirm password inputs | **uncontrolled** — no state, no handler | NO-OP |
| Default format / timer / daily reminder toggles | local state | NO-OP (not persisted, not used by the drill engine) |

Status: NO-OP (whole screen).

### 2.10 AdminPanel — `AdminPanel.jsx`

Reached: after admin auth, when `adminViewMode === 'admin'`. Tabs: `overview | users | rules | broadcast | audit` with own back-stack.

**Overview (Telemetry):** KPIs (total accounts, drills logged, platform accuracy, suspended users), rank distribution bar chart, recent audit (top 8). Data computed from localStorage accounts + per-user progress. WORKING (local).

**Users:** search (name/email/tier), role filter (all/student/admin/suspended); per user: tier crest, stars, drills, avg, season name; actions:

| Action | Handler | Status |
|---|---|---|
| Suspend / Activate | `handleToggleSuspend` (343) — self disabled | WORKING (local) |
| Make Admin / Demote | `handleToggleRole` (361) — self disabled; confirm dialog | WORKING (local) |
| Reset progress | `handleResetProgress` (386) — removes `academiu_progress_<email>` | WORKING (local) |
| Delete account | `handleDeleteAccount` (404) — self disabled; confirm | WORKING (local) |

**Rules:** tier min inputs (Warrior locked 0, auto-bumped +5 if invalid), pass target (10–100), win trigger (≥2), loss trigger (≥2), min questions (≥5), timer minutes (≥1); Save (`handleSaveRules` 438) → `onUpdateConfig` → `handleUpdateSystemConfig` (App.jsx:322, localStorage); Reset Defaults (`handleResetRules` 470). WORKING (local).

**Broadcast:** announcement textarea + 3 preset buttons, clear banner, publish (`handleSaveBroadcast` 484), live banner preview, maintenance kill switch (`handleToggleMaintenanceImmediate` 509). WORKING (local).

**Audit:** search filter, Export JSON (client blob download, 536), **Clear button** (`handleClearAuditLogs` 529 — exists in GUI; backend D5 says no clear endpoint, so this must be removed). Log entries: `{id, timestamp (display string), adminEmail, action, details, severity}`, capped 150. WORKING (local).

Admin-specific states: "Student Preview" switch (App.jsx:754 → normal shell with `isAdminPreview` and "Admin Portal" return button in GameShell:63–72). Maintenance/announcement banner shows inside AdminPanel too.

### 2.11 RankUpModal — `RankUpModal.jsx`

Display-only celebration when `rankUpData` set (App.jsx:644–651 when `starDelta > 0` and tier changed). Two stages ("flying" 1.15 s → "promoted"), Continue closes. WORKING (display).

### 2.12 GameShell + AnnouncementBanner + LobbyBackground

`GameShell.jsx`: HUD (back disabled when no history, logo→dashboard, guest badge, admin preview button, name/email, logout), banner slot, bottom dock (6 buttons, labels shortened: Report/Arena/Folders/Records). **Dead props:** App passes `rankInfo`, `isCollapsed`, `onToggleCollapse` (App.jsx:780–784) but GameShell never declares or uses them (its signature at lines 7–21 has no such props). `AnnouncementBanner`: renders `null` when empty; `role="status" aria-live="polite"`. `LobbyBackground`: static image with CSS fallback. All WORKING.

---

## 3. End-to-end user flows (as implemented today)

**First visit & sign-up.** FrontPage (announcement/maintenance banner from localStorage config) → Sign Up → validates name/@email/password ≥6/confirm/duplicate → saves plain-text account in `academiu_registered_accounts` → App shows 1.8 s loading → SeasonSetupModal (onboarding) → `handleCreateSeason` → dashboard with 24 stars and 3 hardcoded sample drills + 4 default folders.

**Returning student.** Sign In → `loadAccountProgress` reads `academiu_progress_<email>` (fallback 24 stars / defaults) → dashboard. If maintenance is on in `academiu_system_config`, non-admin sessions are cleared on load (App.jsx:306–309).

**Season setup.** Dashboard pencil → inline editor (name, years 0–10, months 0–11; empty name or 0+0 rejected in `handleUpdateSeason`) or "New Season" modal → archives current season with `endedAt`, `finalStars`, `finalTier` + snapshots of folders/drills, resets everything.

**Creating subject folders.** Registration tab → name → duplicate check → folder added (no creditHours). Delete requires `window.confirm`.

**Running a drill.** Arena tab (or Battle button) → pick folder, subtopic text, format, timer → attach files (**names only**) → Start → fake 6.5 s loading → 10 hardcoded questions → answer (MCQ buttons / text for fill-blank) → 5-minute countdown (auto-submit at 0) or count-up → Submit → local grading (100/80/60 star bands) → `handleCompleteDrill` applies streaks/star delta → result card (score, correct/total, time, stars, streak event) → optional Review Answers (per-question breakdown) → Retry / Next Drill / Records. Rank-up modal appears if the tier changed.

**Records & stats.** Records tab → folder grid (avg, weak topics, files) → folder detail → Redo (generator in redo mode reusing the saved questions) / Delete. Report tab → KPIs, subject bar chart, All/Weak drill records with replay/delete, Archives tab with per-season final rank, folders, drills, delete archive.

**Settings.** Toggles and inputs exist; Save shows a toast and nothing persists (NO-OP).

**Admin login.** Admin tab → email+password (localStorage accounts; seeded default `admin@academiu.com` / `admin123`) → step 2 modal asks to **re-type the same email** (fake Google) → AdminPanel. Suspend/role/reset/delete users, edit rules, publish banner, toggle maintenance, view/clear/export audit — all localStorage. "Student Preview" switches to the student shell.

**Maintenance mode.** Admin toggles it → saved in `academiu_system_config` → FrontPage locks Sign In/Sign Up/Google/Guest and forces the Admin tab; existing student sessions are dropped on reload only.

**Guest mode.** FrontPage → Guest enters with an empty session: temporary "Guest Session", 14 stars, no folders/history, everything playable but `saveAll` is skipped so nothing survives logout.

**Logout.** `handleLogout` (App.jsx:452) clears `academiu_active_user` and resets all in-memory state; per-email progress stays in localStorage.

---

## 4. Business rules implemented in the GUI

| Rule | Value | Where |
|---|---|---|
| Score | `round(correct / total × 100)` | QuestionGenerator.jsx:376 |
| Stars | 100% → 3 · ≥80% → 2 · ≥60% → 1 · else 0 | QuestionGenerator.jsx:377 (60/80 hardcoded, ignores `passTarget`) |
| Pass mark | 60 | Hardcoded: DashboardOverview.jsx:48, BattleStatsReport.jsx:69/75/81/95, QuestionGenerator.jsx:377/918, AcademicRecords.jsx:27–28/234, Registration.jsx:234 |
| Win streak | 3★ drill → winStreak+1, lossStreak=0; at ≥ `winStreakTrigger` (default 5) → `starDelta = stars×2` + event | App.jsx:592–610 |
| Loss streak | 0★ → lossStreak+1; at ≥ `lossStreakTrigger` (default 2) → `starDelta = −1`, reset | App.jsx:615–625 |
| 1–2★ | both streaks reset; `starDelta = starsEarned` | App.jsx:611–614 |
| Stars floor | `totalStars = max(0, totalStars + starDelta)` | App.jsx:627 |
| Tier | highest tier with `min ≤ stars`; progress % to next tier | App.jsx:149–174 |
| Tier thresholds | Warrior 0, Elite 15, Master 30, Grandmaster 45, Epic 60, Legend 75, Mythic 100 | App.jsx:121–128 |
| Timer | 300 s countdown (or count up), auto-submit at 0 | QuestionGenerator.jsx:27, 309–313 (hardcoded; ignores `countdownMinutes`) |
| Questions per drill | 10 | QuestionGenerator.jsx:36–191, 356, 673 (hardcoded; ignores `minQuestions`) |
| Season duration | years ≥ 0, months ≥ 0, sum > 0; editor rejects empty/zero | SeasonSetupModal.jsx:18–19, App.jsx:526–540 |
| Register password | ≥ 6 chars, must match confirm | FrontPage.jsx:204–212 |
| Email | must contain `@`, lowercased | FrontPage.jsx:199 |
| Subject folder | non-empty, case-insensitive duplicate rejected | Registration.jsx:30–41 |
| Drill start | subject + ≥ 1 file required | QuestionGenerator.jsx:224, 337 |
| New account stars | 24 (guest 14) | App.jsx:352–379, 415 |
| Guest persistence | none | App.jsx:333 |
| Admin seed | `admin@academiu.com` / `admin123` | FrontPage.jsx:27–34 |
| Admin tier min validation | Warrior locked 0, others auto +5 if ≤ previous | AdminPanel.jsx:441–449 |

---

## 5. Missing, incomplete, dead code

### 5.1 NO-OP / hardcoded / unfinished

- `SettingsTab` — entire screen NO-OP (profile, password, defaults, daily reminder: nothing persists; password fields uncontrolled).
- Fake Google modal (student + admin step 2) — typed email, no OAuth.
- Drill questions — hardcoded pool of 10 per format; uploaded file **contents are never read** (only names).
- Timer / question count — hardcoded 300 s / 10, ignoring admin rules.
- `passTarget` — set by admin, shown on FrontPage, but the student scoring/weak-topic logic uses hardcoded 60.
- `creditHours` — displayed by AcademicRecords (lines 140, 396) but never set anywhere → renders "undefined Credits".
- Daily reminder — toggle exists, no behaviour.

### 5.2 Expected features that do not exist in the GUI

- Exam-results CRUD screen (the `6bdc644` AcademicRecords CRUD page was replaced by the drill vault; backend has `/api/exam-results` but no screen uses it).
- Weakness-records CRUD screen (backend exists; GUI computes "weak topics" inline only).
- `/api/reports/performance` and `/api/reports/achievement` — no screen (BattleStats shows a subject-average chart + drill list only).
- Subtopic detection/verification UI (subtopic is a free-text input; no `/api/subtopics/*` usage).
- Forgot password, profile photo, notifications, logout confirmation, per-question timer, season deletion from the student side (only archive delete exists).

### 5.3 Dead code

| Item | Where | Why dead |
|---|---|---|
| `handleRenameSubjectFolder` | App.jsx:572–590 | never called — `onRenameSubjectFolder` is wired to the delete handler (App.jsx:831) |
| `rankInfo`, `isCollapsed`, `onToggleCollapse` props passed to GameShell | App.jsx:780–784 | GameShell.jsx signature (7–21) has no such props |
| `isCollapsed` state | App.jsx:280 | only used to pass a dead prop |
| `dailyReminder` / `defaultFormat` / `defaultTimer` in Settings | SettingsTab.jsx:7–9 | reset by Save and never used |
| `previewTiers` | FrontPage.jsx:389 | hardcoded display list, duplicated in config |
| `MATCH_TIPS` item 1–2 | QuestionGenerator.jsx:29–34 | descriptive text only |

No `console.log`, `TODO`, `FIXME`, `debugger`, or `alert` found anywhere in `src/`.

---

## 6. Comparison with the backend (`backend/docs/api.md`)

| Backend endpoint | GUI screen uses it? | Component that would call it | Gap |
|---|---|---|---|
| POST `/api/auth/register` | No | FrontPage | localStorage accounts instead; plain-text passwords |
| POST `/api/auth/login` | No | FrontPage | local compare |
| POST `/api/auth/guest` | No | FrontPage | local guest object |
| POST `/api/auth/logout` | No | GameShell → App | only clears local state |
| POST `/api/auth/google` | No | FrontPage | fake typed-email modal |
| POST `/api/auth/admin/google-verify` | No | FrontPage | fake step 2 |
| GET `/api/me` | No | App | progress blob in localStorage |
| PATCH `/api/me` | No | SettingsTab | NO-OP |
| PUT `/api/me/password` | No | SettingsTab | uncontrolled inputs |
| PUT `/api/me/preferences` | No | SettingsTab | NO-OP |
| GET `/api/config/public` | No | FrontPage | reads `systemConfig` prop (localStorage) |
| GET `/api/config` | No | App | `loadSystemConfig` |
| PUT `/api/config` | No | AdminPanel | `onUpdateConfig` → localStorage |
| GET `/api/seasons/current` | No | App | `currentSeason` state |
| POST `/api/seasons` | No | SeasonSetupModal → App | `handleCreateSeason` local |
| PATCH `/api/seasons/{id}` | No | Dashboard | `handleUpdateSeason` local |
| GET `/api/seasons/archived` | No | App | `archivedSeasons` state |
| DELETE `/api/seasons/{id}` | No | BattleStatsReport | `handleDeleteArchivedSeason` local |
| GET `/api/subjects` | No | App | `registeredSubjects` state |
| POST `/api/subjects` | No | Registration | `handleAddSubjectFolder` local |
| PATCH `/api/subjects/{id}` | No (BROKEN) | AcademicRecords | rename wired to delete handler |
| DELETE `/api/subjects/{id}` | No | Registration/AcademicRecords | local |
| POST `/api/subtopics/detect` | **No screen** | — | subtopic is free text |
| POST `/api/subtopics/verify` | **No screen** | — | — |
| POST `/api/drills` | No | QuestionGenerator | `buildDrillQuestions` hardcoded |
| POST `/api/drills/{id}/submit` | No | QuestionGenerator | local grading |
| GET `/api/drills` | No | AcademicRecords/BattleStats | `matchHistory` prop |
| GET `/api/drills/{id}` | No | QuestionGenerator (redo) | reuses saved object |
| DELETE `/api/drills/{id}` | No | AcademicRecords/BattleStats | local filter |
| GET `/api/weaknesses` | No | Dashboard/AcademicRecords | computed locally |
| GET/POST/PATCH/DELETE `/api/weakness-records` | **No screen** | — | — |
| GET/POST/PATCH/DELETE `/api/exam-results` | **No screen** | — | — |
| GET `/api/reports/performance` | **No screen** | — | BattleStats is partial/different |
| GET `/api/reports/achievement` | **No screen** | — | — |
| GET `/api/admin/users` | No | AdminPanel | localStorage accounts + progress |
| PATCH `/api/admin/users/{id}` | No | AdminPanel | suspend/role local |
| POST `/api/admin/users/{id}/reset-progress` | No | AdminPanel | removes progress key |
| DELETE `/api/admin/users/{id}` | No | AdminPanel | local filter |
| GET `/api/admin/telemetry` | No | AdminPanel | computed locally |
| GET `/api/admin/audit-logs` | No | AdminPanel | localStorage key |
| GET `/api/admin/audit-logs/export` | No | AdminPanel | client blob download |

**Backend endpoints with no GUI screen at all:** `/api/subtopics/*`, `/api/weakness-records/*`, `/api/exam-results/*`, `/api/reports/performance`, `/api/reports/achievement`.

**GUI features with no backend counterpart:** fake Google modal (replaced by real OAuth flow), rank-up animation, 7-tier ladder modal, lobby background image, announcement presets, "Student Preview" toggle, redo-with-saved-questions (covered by `GET /api/drills/{id}`).

---

## 7. Quality notes

- **Accessibility:** most buttons are `type="button"`; HUD/back/logo buttons have `aria-label`; `AnnouncementBanner` has `role="status" aria-live="polite"`; crests/logos have `alt`. Weak spots: several icon-only buttons (rename/delete in AcademicRecords, record actions in BattleStats) have `title` but no `aria-label`; the file-upload uses a `<label>` with a hidden input (ok) but no keyboard-hint text; the fake-Google and ladder modals are not focus-trapped; dock labels rely partly on icons.
- **Responsive:** Tailwind breakpoints throughout (`sm/md/lg/xl` grids, `hidden sm:inline` labels); fixed-height "no outer scroll" shell with inner scroll areas (`game-fit`, `game-scroll`); mobile bottom dock. Admin tables collapse into wrapped rows.
- **Errors:** inline banners (FrontPage, Registration, QuestionGenerator), toast (AdminPanel, Settings, Registration success), `window.confirm` for destructive actions, disabled submit buttons as primary validation. No global error boundary; no network errors exist to show.
- **Debug leftovers:** none found (no `console.log`/`TODO`/`FIXME`/`debugger`/`alert`).
- **Data risks (pre-existing):** plain-text passwords in localStorage; fake Google auth; client-side admin authorization; answers shipped in the drill record object (`questions` array includes `answer` + `explanation` and is stored in the progress blob).

---

## 8. Summary table

| Screen | Works today | Fake or hardcoded | Needs the API | Notes |
|---|---|---|---|---|
| FrontPage (auth) | ✅ | Google modal + admin 2FA fake | auth/* | plain-text passwords; fake second factor |
| App loading screen | ✅ | fake 1.8 s progress | — | cosmetic |
| SeasonSetupModal | ✅ | — | seasons POST | local only |
| Dashboard | ✅ | weak-topic threshold 60 | me, config, seasons, weaknesses | passTarget ignored |
| Registration | ✅ | — | subjects | no creditHours |
| QuestionGenerator | ✅ | questions, 300 s timer, 6.5 s loading | drills, subtopics | files never read |
| AcademicRecords | ⚠️ rename BROKEN | — | subjects, drills | creditHours undefined |
| BattleStatsReport | ✅ | — | drills, seasons, weaknesses | no performance/achievement report |
| SettingsTab | ❌ NO-OP | — | me/* | nothing persists |
| AdminPanel | ✅ | — | admin/*, config | clear-audit button must go |
| RankUpModal | ✅ (display) | — | — | client-only |
| GameShell / banners / lobby bg | ✅ | — | config public (banner) | dead rankInfo/collapse props |

## 9. Top 10 before the GUI is ready to connect to the backend

1. **Fix the folder-rename bug** — `App.jsx:831` passes `handleDeleteSubjectFolder` to `onRenameSubjectFolder`; wire `handleRenameSubjectFolder`.
2. **Add an API client + token handling** — `Authorization: Bearer`, store the token after register/login/guest, handle 401/403/422/429/503.
3. **Replace the fake Google modal** with `@react-oauth/google` and real admin step 2 (`/api/auth/admin/google-verify`).
4. **Swap localStorage auth** for `/api/auth/*` and `/api/me` (drop plain-text passwords).
5. **Use `/api/config/public` + `/api/config`** and replace hardcoded 60 / 300 s / 10 questions with `passTarget` / `countdownMinutes` / `minQuestions` in the drill engine, Dashboard, and reports.
6. **Replace `buildDrillQuestions`** with `POST /api/drills` (no answers) and `POST /api/drills/{id}/submit` (server grading); render `result` + `review`.
7. **Wire SettingsTab** to `PATCH /api/me`, `PUT /api/me/password`, `PUT /api/me/preferences`.
8. **Build the missing screens** for `/api/exam-results`, `/api/weakness-records`, and `/api/reports/performance` + `/achievement` (backend already exists).
9. **Remove the "Clear" audit-log button** (append-only per backend D5) and move the audit log to `/api/admin/audit-logs`.
10. **Clean up dead code and localStorage fallbacks** screen by screen: drop `rankInfo`/`isCollapsed`/`onToggleCollapse` from GameShell, remove the unused rename handler, and delete the fake seed data once the API returns real data.
