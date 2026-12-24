"""Current user profile, preferences and password."""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, status

from .. import security
from ..db import get_db
from ..ratelimit import PASSWORD_LIMIT, limiter
from ..schemas import MeResponse, PasswordUpdate, PreferencesUpdate, ProfileUpdate
from ..scoring import tier_info
from ..security import get_current_user, require_student

router = APIRouter(tags=["me"])

FALLBACK_TIER = {"tier": "Warrior", "next_tier": None, "progress_pct": 100}


def _user_out(user: dict) -> dict:
    return {
        "name": user["user_name"],
        "email": user["user_email"],
        "role": user["role"],
        "is_guest": user["is_guest"],
        "provider": user["auth_provider"],
    }


def _normalize_format(value: str) -> str:
    v = value.strip().lower()
    if v == "mcq":
        return "MCQ"
    if v in ("fill_blank", "fill-in-the-blank", "fill in the blank"):
        return "FILL_BLANK"
    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "defaultFormat must be MCQ or Fill-in-the-Blank")


@router.get("/api/me", response_model=MeResponse)
def me(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict:
    db = get_db()
    config_rows = db.table("system_config").select("tiers").eq("id", 1).limit(1).execute().data
    tiers = config_rows[0]["tiers"] if config_rows else []

    if user["is_guest"]:
        stars = win_streak = loss_streak = 0
        prefs = {"default_format": "MCQ", "default_timer": True, "daily_reminder": True}
    else:
        rows = (
            db.table("users")
            .select("total_stars,win_streak,loss_streak,default_format,default_timer,daily_reminder")
            .eq("user_id", user["user_id"])
            .limit(1)
            .execute()
            .data
        )
        stars, win_streak, loss_streak = (
            (rows[0]["total_stars"], rows[0]["win_streak"], rows[0]["loss_streak"]) if rows else (0, 0, 0)
        )
        prefs = {
            "default_format": (rows[0].get("default_format") if rows else None) or "MCQ",
            "default_timer": rows[0].get("default_timer", True) if rows else True,
            "daily_reminder": rows[0].get("daily_reminder", True) if rows else True,
        }

    info = tier_info(stars, tiers) if tiers else FALLBACK_TIER
    return {
        "user": _user_out(user),
        "total_stars": stars,
        "win_streak": win_streak,
        "loss_streak": loss_streak,
        "tier": info["tier"],
        "next_tier": info["next_tier"],
        "progress_pct": info["progress_pct"],
        "default_format": prefs["default_format"],
        "default_timer": prefs["default_timer"],
        "daily_reminder": prefs["daily_reminder"],
    }


@router.patch("/api/me")
def update_profile(body: ProfileUpdate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    db = get_db()
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a valid email address")

    existing = db.table("users").select("user_id").eq("user_email", email).execute().data
    if any(u["user_id"] != user["user_id"] for u in existing):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already in use")

    rows = db.table("users").update({
        "user_name": body.name.strip(),
        "user_email": email,
    }).eq("user_id", user["user_id"]).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    return _user_out({**user, **rows[0]})


@router.put("/api/me/password", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(PASSWORD_LIMIT)
def change_password(request: Request, body: PasswordUpdate, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    db = get_db()
    row = db.table("users").select("password_hash,token_version").eq("user_id", user["user_id"]).limit(1).execute().data
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    if not row[0].get("password_hash"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Google accounts cannot change their password here")
    if not security.verify_password(body.current_password, row[0]["password_hash"]):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    db.table("users").update({
        "password_hash": security.hash_password(body.new_password),
        "token_version": int(row[0].get("token_version", 0)) + 1,
    }).eq("user_id", user["user_id"]).execute()
    return None


@router.post("/api/me/logout-all", status_code=status.HTTP_204_NO_CONTENT)
def logout_all(user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    db = get_db()
    rows = db.table("users").select("token_version").eq("user_id", user["user_id"]).limit(1).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    db.table("users").update({
        "token_version": int(rows[0].get("token_version", 0)) + 1,
    }).eq("user_id", user["user_id"]).execute()
    return None


@router.put("/api/me/preferences", status_code=status.HTTP_204_NO_CONTENT)
def update_preferences(body: PreferencesUpdate, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    get_db().table("users").update({
        "default_format": _normalize_format(body.default_format),
        "default_timer": body.default_timer,
        "daily_reminder": body.daily_reminder,
    }).eq("user_id", user["user_id"]).execute()
    return None
