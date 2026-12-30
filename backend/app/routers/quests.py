"""Daily Quests: non-AI quest status and idempotent star claim endpoints."""
from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field

from ..db import get_db
from ..scoring import tier_info
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/quests", tags=["quests"])

try:
    KL_TZ = ZoneInfo("Asia/Kuala_Lumpur")
except Exception:
    KL_TZ = timezone(timedelta(hours=8))

UTC_TZ = timezone.utc

QUEST_REWARDS: dict[str, int] = {
    "warmup_drill": 2,
    "focus_mastery": 3,
    "raid_push": 5,
    "streak_chest_5d": 8,
}


class ClaimQuestBody(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    quest_date: date = Field(alias="questDate")


def _kl_day_bounds_utc_iso(quest_date: date) -> tuple[str, str]:
    start_kl = datetime.combine(quest_date, time.min, tzinfo=KL_TZ)
    end_kl = start_kl + timedelta(days=1)
    return (
        start_kl.astimezone(UTC_TZ).isoformat(),
        end_kl.astimezone(UTC_TZ).isoformat(),
    )


def _load_config(db: Any) -> dict[str, Any]:
    rows = (
        db.table("system_config")
        .select("pass_target,win_streak_trigger,tiers")
        .eq("id", 1)
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        return {"pass_target": 60, "win_streak_trigger": 5, "tiers": []}
    row = rows[0]
    return {
        "pass_target": int(row.get("pass_target") or 60),
        "win_streak_trigger": int(row.get("win_streak_trigger") or 5),
        "tiers": row.get("tiers") or [],
    }


def _fetch_submitted_sessions_for_day(db: Any, user_id: str, quest_date: date) -> list[dict[str, Any]]:
    start_utc, end_utc = _kl_day_bounds_utc_iso(quest_date)
    rows = (
        db.table("practice_session")
        .select("session_id,score,purpose,status,submitted_at,session_at")
        .eq("user_id", user_id)
        .eq("status", "submitted")
        .gte("submitted_at", start_utc)
        .lt("submitted_at", end_utc)
        .execute()
        .data
        or []
    )
    if rows:
        return rows

    # Fallback if a row only populated session_at
    return (
        db.table("practice_session")
        .select("session_id,score,purpose,status,submitted_at,session_at")
        .eq("user_id", user_id)
        .eq("status", "submitted")
        .is_("submitted_at", "null")
        .gte("session_at", start_utc)
        .lt("session_at", end_utc)
        .execute()
        .data
        or []
    )


def _fetch_user_stats(db: Any, user_id: str) -> dict[str, int] | None:
    rows = (
        db.table("users")
        .select("total_stars,win_streak")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
        .data
        or []
    )
    if not rows:
        return None
    return {
        "total_stars": int(rows[0].get("total_stars") or 0),
        "win_streak": int(rows[0].get("win_streak") or 0),
    }


def _get_claimed_keys(db: Any, user_id: str, quest_date: date) -> list[str]:
    rows = (
        db.table("daily_quest_claims")
        .select("quest_key")
        .eq("user_id", user_id)
        .eq("quest_date", quest_date.isoformat())
        .execute()
        .data
        or []
    )
    return [str(r["quest_key"]) for r in rows if r.get("quest_key")]


def _verify_quest_completed(
    db: Any,
    user_id: str,
    quest_key: str,
    quest_date: date,
    pass_target: int,
    streak_target: int,
    win_streak: int,
) -> bool:
    sessions = _fetch_submitted_sessions_for_day(db, user_id, quest_date)

    if quest_key == "warmup_drill":
        return len(sessions) >= 1
    if quest_key == "focus_mastery":
        return any(float(s.get("score") or 0) >= pass_target for s in sessions)
    if quest_key == "raid_push":
        return any(str(s.get("purpose") or "").lower() in {"boss", "raid"} for s in sessions)
    if quest_key == "streak_chest_5d":
        return win_streak >= streak_target
    return False


@router.get("/daily")
def get_daily_quests(
    quest_date: date | None = Query(None, alias="date"),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> dict[str, Any]:
    target_date = quest_date or datetime.now(KL_TZ).date()
    if user.get("is_guest"):
        return {"questDate": target_date.isoformat(), "claimedKeys": []}

    db = get_db()
    claimed_keys = _get_claimed_keys(db, user["user_id"], target_date)
    return {
        "questDate": target_date.isoformat(),
        "claimedKeys": claimed_keys,
    }


@router.post("/daily/{quest_key}/claim")
def claim_daily_quest(
    quest_key: str,
    body: ClaimQuestBody,
    user: Annotated[dict[str, Any], Depends(require_student)] = None,
) -> dict[str, Any]:
    if quest_key not in QUEST_REWARDS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown quest")

    today_kl = datetime.now(KL_TZ).date()
    if body.quest_date > today_kl:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Future quest date is not allowed")

    db = get_db()
    user_id = user["user_id"]
    cfg = _load_config(db)

    stats = _fetch_user_stats(db, user_id)
    if stats is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "User record not found in users table",
        )

    if not _verify_quest_completed(
        db=db,
        user_id=user_id,
        quest_key=quest_key,
        quest_date=body.quest_date,
        pass_target=cfg["pass_target"],
        streak_target=cfg["win_streak_trigger"],
        win_streak=stats["win_streak"],
    ):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Quest requirements not met yet")

    existing = (
        db.table("daily_quest_claims")
        .select("id")
        .eq("user_id", user_id)
        .eq("quest_date", body.quest_date.isoformat())
        .eq("quest_key", quest_key)
        .limit(1)
        .execute()
        .data
    )
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Quest already claimed")

    stars_awarded = QUEST_REWARDS[quest_key]
    prev_stars = stats["total_stars"]
    old_tier = tier_info(prev_stars, cfg["tiers"])["tier"] if cfg["tiers"] else "Warrior"

    try:
        db.table("daily_quest_claims").insert(
            {
                "user_id": user_id,
                "quest_date": body.quest_date.isoformat(),
                "quest_key": quest_key,
                "stars_awarded": stars_awarded,
            }
        ).execute()
    except Exception as exc:
        msg = str(exc).lower()
        if "duplicate" in msg or "unique" in msg or "23505" in msg:
            raise HTTPException(status.HTTP_409_CONFLICT, "Quest already claimed") from exc
        if "23503" in msg or "foreign key" in msg:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Claim table foreign key mismatch on user_id. Drop daily_quest_claims_user_id_fkey or point it to public.users(user_id).",
            ) from exc
        raise

    new_total = prev_stars + stars_awarded
    db.table("users").update({"total_stars": new_total}).eq("user_id", user_id).execute()
    new_tier = tier_info(new_total, cfg["tiers"])["tier"] if cfg["tiers"] else "Warrior"

    return {
        "claimed": True,
        "questKey": quest_key,
        "questDate": body.quest_date.isoformat(),
        "starsAwarded": stars_awarded,
        "totalStars": new_total,
        "tierChanged": new_tier != old_tier,
        "oldTier": old_tier,
        "newTier": new_tier,
    }