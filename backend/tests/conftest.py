"""In-memory stand-in for the Supabase client. No keys, no network, no database writes."""
import pytest
from fastapi.testclient import TestClient

from app.ratelimit import limiter

# Tests make many register/login calls; keep rate limiting off for the suite.
limiter.enabled = False


class FakeResult:
    def __init__(self, data):
        self.data = data


class _Rpc:
    def __init__(self, data):
        self.data = data

    def execute(self):
        return FakeResult(self.data)


class FakeQuery:
    def __init__(self, rows, table_name, db, operation="select", payload=None, columns=None):
        self.rows = rows
        self.table_name = table_name
        self.db = db
        self.operation = operation
        self.payload = payload
        self.columns = [c.strip() for col in (columns or []) for c in col.split(",")]
        self.filters = []
        self.gte_filters = []
        self.orderings = []

    def select(self, *columns):
        self.columns = [c.strip() for col in columns for c in col.split(",")]
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def gte(self, column, value):
        self.gte_filters.append((column, value))
        return self

    def limit(self, *_args):
        return self

    def order(self, column, desc=False):
        self.orderings.append((column, desc))
        return self

    def update(self, payload):
        self.operation = "update"
        self.payload = payload
        return self

    def delete(self):
        self.operation = "delete"
        return self

    def execute(self):
        matched = [
            row for row in self.rows
            if all(row.get(c) == v for c, v in self.filters)
            and all(str(row.get(c) or "") >= str(v) for c, v in self.gte_filters)
        ]

        if self.operation == "insert":
            self.rows.append(self.payload)
            return FakeResult([self.payload])

        if self.operation == "update":
            for row in matched:
                row.update(self.payload)
            return FakeResult([dict(row) for row in matched])

        if self.operation == "delete":
            for row in matched:
                self.rows.remove(row)
            return FakeResult([dict(row) for row in matched])

        result = []
        for row in matched:
            out = dict(row)
            for col in self.columns:
                if col.endswith("(*)"):
                    child = col[:-3]
                    fk = f"{self.table_name}_id"
                    out[child] = [
                        dict(c) for c in self.db.tables.get(child, [])
                        if c.get(fk) == row.get(fk)
                    ]
            result.append(out)

        for column, desc in reversed(self.orderings):
            result.sort(
                key=lambda r: (r.get(column) is not None, str(r.get(column) if r.get(column) is not None else "")),
                reverse=desc,
            )
        return FakeResult(result)


class FakeTable:
    def __init__(self, name, rows, db, defaults=None):
        self.name = name
        self.rows = rows
        self.db = db
        self.defaults = defaults or {}

    def select(self, *columns):
        return FakeQuery(self.rows, self.name, self.db, columns=list(columns))

    def insert(self, payload):
        return FakeQuery(self.rows, self.name, self.db, "insert", {**self.defaults, **payload})

    def update(self, payload):
        return FakeQuery(self.rows, self.name, self.db, "update", payload)

    def delete(self):
        return FakeQuery(self.rows, self.name, self.db, "delete")


USER_DEFAULTS = {
    "total_stars": 0,
    "win_streak": 0,
    "loss_streak": 0,
    "status": "active",
    "auth_provider": "email",
    "token_version": 0,
}


class FakeDB:
    def __init__(self):
        self.tables = {
            "users": [],
            "system_config": [{
                "id": 1,
                "pass_target": 60,
                "win_streak_trigger": 5,
                "loss_streak_trigger": 2,
                "min_questions": 10,
                "countdown_minutes": 5,
                "announcement": "",
                "maintenance_mode": False,
                "tiers": [
                    {"name": "Warrior", "min": 0},
                    {"name": "Elite", "min": 15},
                    {"name": "Master", "min": 30},
                ],
                "updated_at": "now",
            }],
        }

    def table(self, name):
        rows = self.tables.setdefault(name, [])
        return FakeTable(name, rows, self, USER_DEFAULTS if name == "users" else None)

    def rpc(self, name, params):
        # Simulates the start_season SQL function for tests; other RPCs return nothing.
        if name == "start_season":
            user_id = params["p_user_id"]
            for season in self.tables.get("season", []):
                if season.get("user_id") == user_id and season.get("is_current"):
                    season["is_current"] = False
                    season["ended_at"] = "now"
            for account in self.tables.get("users", []):
                if account.get("user_id") == user_id:
                    account.update({"total_stars": 0, "win_streak": 0, "loss_streak": 0})
            new_id = f"season-{len(self.tables.setdefault('season', [])) + 1}"
            self.tables.setdefault("season", []).append({
                "season_id": new_id,
                "user_id": user_id,
                "name": params["p_name"],
                "duration_years": params["p_years"],
                "duration_months": params["p_months"],
                "is_current": True,
                "created_at": "now",
                "ended_at": None,
                "final_stars": None,
                "final_tier": None,
            })
            return _Rpc([new_id])
        return _Rpc([])


@pytest.fixture
def fake_db(monkeypatch):
    db = FakeDB()
    monkeypatch.setenv("JWT_SECRET", "test-secret-that-is-at-least-32-bytes!")
    monkeypatch.setattr("app.security.get_db", lambda: db)
    monkeypatch.setattr("app.routers.auth.get_db", lambda: db)
    monkeypatch.setattr("app.routers.me.get_db", lambda: db)
    monkeypatch.setattr("app.routers.config.get_db", lambda: db)
    monkeypatch.setattr("app.routers.seasons.get_db", lambda: db)
    monkeypatch.setattr("app.routers.subjects.get_db", lambda: db)
    monkeypatch.setattr("app.routers.drills.get_db", lambda: db)
    monkeypatch.setattr("app.routers.weaknesses.get_db", lambda: db)
    monkeypatch.setattr("app.routers.reports.get_db", lambda: db)
    monkeypatch.setattr("app.routers.admin.get_db", lambda: db)
    return db


@pytest.fixture
def client(fake_db):
    from app.main import app
    return TestClient(app)


@pytest.fixture
def rate_limited():
    """Enable the limiter for one test, then restore the suite-wide default."""
    limiter.reset()
    limiter.enabled = True
    try:
        yield
    finally:
        limiter.enabled = False
        limiter.reset()
