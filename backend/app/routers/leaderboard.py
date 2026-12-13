"""Competitive Leaderboard: Overall Rank, Specific Rank (Subject), and Among Friends."""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from ..db import get_db
from ..scoring import tier_info
from ..security import get_current_user

router = APIRouter(prefix="/api/leaderboard", tags=["leaderboard"])

FALLBACK_TIERS = [
    {"name": "Warrior", "min": 0},
    {"name": "Elite", "min": 15},
    {"name": "Master", "min": 30},
    {"name": "Grandmaster", "min": 45},
    {"name": "Epic", "min": 60},
    {"name": "Legend", "min": 75},
    {"name": "Mythic", "min": 100},
]


def _load_tiers(db) -> list[dict]:
    rows = db.table("system_config").select("tiers").eq("id", 1).limit(1).execute().data
    return (rows[0].get("tiers") if rows else None) or FALLBACK_TIERS


def _resolve_tier(stars: int, tiers: list[dict]) -> str:
    return tier_info(stars, tiers)["tier"]


def _attach_stars_to_next(
    db,
    view_name: str,
    rows: list[dict],
    me_row: dict,
    subject_name: str | None = None,
) -> dict:
    user_pos = me_row.get("position", 1)
    user_stars = me_row.get("stars", 0)

    if user_pos <= 1:
        me_row["stars_to_next"] = 0
        return me_row

    above = next((r for r in rows if r.get("position") == user_pos - 1), None)
    if not above and view_name:
        q = db.table(view_name).select("stars").eq("position", user_pos - 1)
        if subject_name:
            q = q.ilike("subject_name", subject_name.strip())
        above_rows = q.limit(1).execute().data
        above = above_rows[0] if above_rows else None

    if above:
        me_row["stars_to_next"] = max(1, above["stars"] - user_stars + 1)
    else:
        me_row["stars_to_next"] = 0

    return me_row


@router.get("/subjects")
def list_leaderboard_subjects(
    user: Annotated[dict[str, Any], Depends(get_current_user)],
) -> list[str]:
    db = get_db()
    rows = db.table("subject_leaderboard").select("subject_name").execute().data or []
    return sorted({r["subject_name"] for r in rows if r.get("subject_name")})


@router.get("/global")
def get_global_leaderboard(
    limit: int = Query(20, ge=1, le=100),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> dict:
    db = get_db()
    tiers = _load_tiers(db)

    rows = (
        db.table("global_leaderboard")
        .select("*")
        .order("position", desc=False)
        .limit(limit)
        .execute()
        .data
        or []
    )
    for r in rows:
        r["rank_tier"] = _resolve_tier(r.get("stars", 0), tiers)

    me_data = None
    if user and not user.get("is_guest") and user.get("user_id"):
        me_rows = (
            db.table("global_leaderboard")
            .select("*")
            .eq("user_id", user["user_id"])
            .limit(1)
            .execute()
            .data
        )
        if me_rows:
            me_data = me_rows[0]
            me_data["rank_tier"] = _resolve_tier(me_data.get("stars", 0), tiers)
            me_data = _attach_stars_to_next(db, "global_leaderboard", rows, me_data)

    return {
        "season_name": "Overall Season Rank",
        "leaderboard": rows,
        "current_user": me_data,
    }


@router.get("/subject/{subject_name}")
def get_subject_leaderboard(
    subject_name: str,
    limit: int = Query(20, ge=1, le=100),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> dict:
    db = get_db()
    tiers = _load_tiers(db)
    clean_subject = subject_name.strip()

    rows = (
        db.table("subject_leaderboard")
        .select("*")
        .ilike("subject_name", clean_subject)
        .order("position", desc=False)
        .limit(limit)
        .execute()
        .data
        or []
    )
    for r in rows:
        r["rank_tier"] = _resolve_tier(r.get("stars", 0), tiers)

    me_data = None
    if user and not user.get("is_guest") and user.get("user_id"):
        me_rows = (
            db.table("subject_leaderboard")
            .select("*")
            .ilike("subject_name", clean_subject)
            .eq("user_id", user["user_id"])
            .limit(1)
            .execute()
            .data
        )
        if me_rows:
            me_data = me_rows[0]
            me_data["rank_tier"] = _resolve_tier(me_data.get("stars", 0), tiers)
            me_data = _attach_stars_to_next(
                db, "subject_leaderboard", rows, me_data, subject_name=clean_subject
            )

    return {
        "season_name": clean_subject,
        "leaderboard": rows,
        "current_user": me_data,
    }


@router.get("/friends")
def get_friends_leaderboard(
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> dict:
    """Returns rankings among the logged-in student and all accepted friends."""
    if not user or user.get("is_guest") or not user.get("user_id"):
        return {
            "season_name": "Among Friends",
            "leaderboard": [],
            "current_user": None,
            "friend_count": 0,
        }

    db = get_db()
    uid = user["user_id"]
    tiers = _load_tiers(db)

    rel_rows = (
        db.table("friendships")
        .select("requester_id,addressee_id")
        .eq("status", "ACCEPTED")
        .or_(f"requester_id.eq.{uid},addressee_id.eq.{uid}")
        .execute()
        .data
        or []
    )

    friend_ids = {
        r["addressee_id"] if r["requester_id"] == uid else r["requester_id"]
        for r in rel_rows
    }
    circle_ids = list({uid, *friend_ids})

    # Re-uses global_leaderboard's exact tie-breaker order, then re-numbers 1..N for the friend circle
    raw_rows = (
        db.table("global_leaderboard")
        .select("*")
        .in_("user_id", circle_ids)
        .order("position", desc=False)
        .execute()
        .data
        or []
    )

    ranked_rows = []
    me_data = None
    for idx, row in enumerate(raw_rows, start=1):
        row["position"] = idx
        row["rank_tier"] = _resolve_tier(row.get("stars", 0), tiers)
        ranked_rows.append(row)
        if row["user_id"] == uid:
            me_data = dict(row)

    if me_data:
        me_data = _attach_stars_to_next(db, "", ranked_rows, me_data)

    return {
        "season_name": "Among Friends",
        "leaderboard": ranked_rows,
        "current_user": me_data,
        "friend_count": len(friend_ids),
    }