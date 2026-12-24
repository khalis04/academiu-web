"""Seasons: current, create, patch, archived, delete."""
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from ..db import get_db
from ..schemas import SeasonCreate
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/seasons", tags=["seasons"])

SEASON_COLS = "season_id,name,duration_years,duration_months,created_at,ended_at,final_stars,final_tier,is_current"


def season_payload(row: dict) -> dict:
    return {
        "id": row["season_id"],
        "name": row["name"],
        "durationYears": row["duration_years"],
        "durationMonths": row["duration_months"],
        "createdAt": row["created_at"],
        "endedAt": row.get("ended_at"),
        "finalStars": row.get("final_stars"),
        "finalTier": row.get("final_tier"),
    }


def subject_payload(row: dict) -> dict:
    return {"id": row["subject_id"], "name": row["name"], "creditHours": row.get("credit_hours")}


@router.get("/current")
def current_season(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict | None:
    if user["is_guest"]:
        return None
    rows = (
        get_db().table("season").select(SEASON_COLS)
        .eq("user_id", user["user_id"]).eq("is_current", True).limit(1).execute().data
    )
    return season_payload(rows[0]) if rows else None


@router.post("", status_code=status.HTTP_201_CREATED)
def create_season(body: SeasonCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    db = get_db()
    result = db.rpc("start_season", {
        "p_user_id": user["user_id"],
        "p_name": body.name.strip(),
        "p_years": body.duration_years,
        "p_months": body.duration_months,
    }).execute()
    new_id = result.data[0] if isinstance(result.data, list) else result.data

    rows = (
        db.table("season").select(SEASON_COLS)
        .eq("season_id", new_id).eq("user_id", user["user_id"]).limit(1).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Season not found")
    return season_payload(rows[0])


@router.patch("/{season_id}")
def update_season(season_id: UUID, body: SeasonCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    season_id = str(season_id)
    rows = (
        get_db().table("season").update({
            "name": body.name.strip(),
            "duration_years": body.duration_years,
            "duration_months": body.duration_months,
        })
        .eq("season_id", season_id).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Season not found")
    return season_payload(rows[0])


@router.get("/archived")
def archived_seasons(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> list[dict]:
    if user["is_guest"]:
        return []
    rows = (
        get_db().table("season").select(f"{SEASON_COLS},subject(*),practice_session(*)")
        .eq("user_id", user["user_id"]).eq("is_current", False)
        .order("ended_at", desc=True).execute().data
    )
    return [
        season_payload(row) | {
            "subjects": [subject_payload(s) for s in row.get("subject", [])],
            "drills": row.get("practice_session", []),
        }
        for row in rows
    ]


@router.delete("/{season_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_season(season_id: UUID, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    db = get_db()
    season_id = str(season_id)
    rows = (
        db.table("season").select("is_current")
        .eq("season_id", season_id).eq("user_id", user["user_id"]).limit(1).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Season not found")
    if rows[0]["is_current"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cannot delete the current season")
    db.table("season").delete().eq("season_id", season_id).eq("user_id", user["user_id"]).execute()
    return None
