"""Subject folders of the current season."""
from datetime import datetime, timezone
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status

from ..db import get_db
from ..schemas import SubjectCreate
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/subjects", tags=["subjects"])

SUBJECT_COLS = "subject_id,name,credit_hours,season_id"


def subject_payload(row: dict) -> dict:
    return {"id": row["subject_id"], "name": row["name"], "creditHours": row.get("credit_hours")}


def _current_season_id(db, user: dict) -> str | None:
    rows = (
        db.table("season").select("season_id")
        .eq("user_id", user["user_id"]).eq("is_current", True).limit(1).execute().data
    )
    return rows[0]["season_id"] if rows else None


@router.get("")
def list_subjects(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> list[dict]:
    if user["is_guest"]:
        return []
    db = get_db()
    season_id = _current_season_id(db, user)
    if not season_id:
        return []
    rows = db.table("subject").select(SUBJECT_COLS).eq("season_id", season_id).eq("user_id", user["user_id"]).execute().data
    return [subject_payload(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_subject(body: SubjectCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    db = get_db()
    season_id = _current_season_id(db, user)
    if not season_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No active season — create a season first")

    name = body.name.strip()
    existing = db.table("subject").select("name").eq("season_id", season_id).execute().data
    if any(s["name"].strip().lower() == name.lower() for s in existing):
        raise HTTPException(status.HTTP_409_CONFLICT, "Subject already exists")

    row = db.table("subject").insert({
        "subject_id": str(uuid4()),
        "user_id": user["user_id"],
        "season_id": season_id,
        "name": name,
        "credit_hours": body.credit_hours,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }).execute().data[0]
    return subject_payload(row)


@router.patch("/{subject_id}")
def update_subject(subject_id: UUID, body: SubjectCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    rows = (
        get_db().table("subject").update({
            "name": body.name.strip(),
            "credit_hours": body.credit_hours,
        })
        .eq("subject_id", str(subject_id)).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    return subject_payload(rows[0])


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(subject_id: UUID, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    rows = (
        get_db().table("subject").delete()
        .eq("subject_id", str(subject_id)).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    return None
