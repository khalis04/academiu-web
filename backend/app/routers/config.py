"""Public and full system config."""
from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from ..audit import write_audit
from ..db import get_db
from ..schemas import ConfigUpdate
from ..security import get_current_user, require_admin

router = APIRouter(prefix="/api/config", tags=["config"])

FULL_COLS = (
    "pass_target,win_streak_trigger,loss_streak_trigger,min_questions,"
    "countdown_minutes,announcement,maintenance_mode,tiers"
)


def _full_payload(row: dict) -> dict:
    return {
        "passTarget": row["pass_target"],
        "winStreakTrigger": row["win_streak_trigger"],
        "lossStreakTrigger": row["loss_streak_trigger"],
        "minQuestions": row["min_questions"],
        "countdownMinutes": row["countdown_minutes"],
        "announcement": row["announcement"],
        "maintenanceMode": row["maintenance_mode"],
        "tiers": row["tiers"],
    }


@router.get("/public")
def public_config() -> dict:
    rows = get_db().table("system_config").select("announcement,maintenance_mode").eq("id", 1).limit(1).execute().data
    if not rows:
        return {"announcement": "", "maintenanceMode": False}
    return {"announcement": rows[0]["announcement"], "maintenanceMode": rows[0]["maintenance_mode"]}


@router.get("")
def full_config(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict:
    rows = get_db().table("system_config").select(FULL_COLS).eq("id", 1).limit(1).execute().data
    return _full_payload(rows[0]) if rows else {}


@router.put("")
def update_config(body: ConfigUpdate, user: Annotated[dict[str, Any], Depends(require_admin)]) -> dict:
    db = get_db()
    payload = {
        "pass_target": body.pass_target,
        "win_streak_trigger": body.win_streak_trigger,
        "loss_streak_trigger": body.loss_streak_trigger,
        "min_questions": body.min_questions,
        "countdown_minutes": body.countdown_minutes,
        "announcement": body.announcement,
        "maintenance_mode": body.maintenance_mode,
        "tiers": [{"name": t.name, "min": t.min} for t in body.tiers],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    rows = db.table("system_config").update(payload).eq("id", 1).execute().data
    write_audit(db, user["user_id"], user["user_email"], "RULES_UPDATED", "System config updated")
    return _full_payload(rows[0] if rows else payload)
