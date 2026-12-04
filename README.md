# Academiu

React + Vite frontend for the ClutchUp Arena study app. The backend (FastAPI + Supabase) lives in `backend/` — its PRD is `backend/docs/Academiu_Backend_PRD.md` and the API reference is `backend/docs/api.md`.

## Run frontend + backend together

**Backend** (terminal 1):
```powershell
cd backend
venv\Scripts\activate
uvicorn app.main:app --reload
```

**Frontend** (terminal 2):
```powershell
npm install
npm run dev
```

Create a local `.env` in the repo root (gitignored):
```
VITE_API_URL=http://localhost:8000
VITE_GOOGLE_CLIENT_ID=<same Google Client ID as the backend>
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server on http://localhost:5173 |
| `npm run build` | Production build |
| `npm run lint` | oxlint |
| `npm run preview` | Preview the production build |

## Notes

- Auth token lives in `localStorage` under `academiu_token`; everything else comes from the API.
- **Progress saved by the old localStorage-only GUI is not moved to the server.** Users of the old version start fresh (0 stars, no folders) after this update.
- Guests and the admin "Student Preview" show a built-in read-only sample dataset (`src/api/demoData.js`) and cannot save anything.
- The frontend has no secrets: only the API address and the public Google Client ID in `.env`.
