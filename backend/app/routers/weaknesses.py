"""Computed weaknesses and weakness records."""
from datetime import datetime, timezone
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..db import get_db
from ..schemas import WeaknessRecordCreate, WeaknessRecordUpdate
from ..security import get_current_user, require_student

router = APIRouter(tags=["weaknesses"])

RECORD_COLS = "weakness_id,subject_name,type,validated,found_at"


def _pass_target(db) -> int:
    rows = db.table("system_config").select("pass_target").eq("id", 1).limit(1).execute().data
    return rows[0]["pass_target"] if rows else 60


def _subject_names(db, user_id: str) -> dict:
    rows = db.table("subject").select("subject_id,name").eq("user_id", user_id).execute().data
    return {r["subject_id"]: r["name"] for r in rows}


def record_payload(r: dict) -> dict:
    return {
        "id": r["weakness_id"],
        "subjectName": r["subject_name"],
        "type": r["type"],
        "validated": r["validated"],
        "foundAt": r["found_at"],
    }


@router.get("/api/weaknesses")
def list_weaknesses(
    season_id: str | None = Query(None, alias="seasonId"),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> list[dict]:
    if user["is_guest"]:
        return []
    db = get_db()
    query = (
        db.table("practice_session")
        .select("subject_id,subtopic,score,correct_count,total_questions,submitted_at")
        .eq("user_id", user["user_id"]).eq("status", "submitted")
    )
    if season_id:
        query = query.eq("season_id", season_id)
    drills = query.execute().data

    pass_target = _pass_target(db)
    names = _subject_names(db, user["user_id"])
    buckets: dict[tuple, dict] = {}
    for d in drills:
        score = float(d.get("score") or 0)
        if score >= pass_target:
            continue
        key = (d.get("subject_id"), d.get("subtopic") or "")
        bucket = buckets.setdefault(key, {"score_sum": 0.0, "missed": 0, "count": 0, "last": ""})
        bucket["score_sum"] += score
        bucket["missed"] += (d.get("total_questions") or 0) - (d.get("correct_count") or 0)
        bucket["count"] += 1
        if d.get("submitted_at") and d["submitted_at"] > bucket["last"]:
            bucket["last"] = d["submitted_at"]

    return [
        {
            "topic": names.get(subject_id, ""),
            "subtopic": subtopic,
            "avgScore": round(b["score_sum"] / b["count"]),
            "missedCount": b["missed"],
            "lastSeen": b["last"],
        }
        for (subject_id, subtopic), b in buckets.items()
    ]


@router.get("/api/weakness-records")
def list_records(
    subject: str | None = Query(None),
    type: str | None = Query(None),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> list[dict]:
    if user["is_guest"]:
        return []
    rows = get_db().table("weakness_record").select(RECORD_COLS).eq("user_id", user["user_id"]).execute().data
    if subject:
        rows = [r for r in rows if subject.lower() in (r.get("subject_name") or "").lower()]
    if type:
        rows = [r for r in rows if r.get("type") == type]
    return [record_payload(r) for r in rows]


@router.post("/api/weakness-records", status_code=status.HTTP_201_CREATED)
def create_record(body: WeaknessRecordCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    db = get_db()
    subject_name = (body.subject_name or "").strip()
    if not subject_name and body.subject_id:
        sub = db.table("subject").select("name").eq("subject_id", body.subject_id).eq("user_id", user["user_id"]).limit(1).execute().data
        if not sub:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
        subject_name = sub[0]["name"]

    row = db.table("weakness_record").insert({
        "weakness_id": str(uuid4()),
        "user_id": user["user_id"],
        "subject_name": subject_name,
        "type": body.type,
        "validated": body.validated,
        "found_at": datetime.now(timezone.utc).isoformat(),
    }).execute().data[0]
    return record_payload(row)


@router.patch("/api/weakness-records/{record_id}")
def update_record(record_id: UUID, body: WeaknessRecordUpdate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    updates = {}
    if body.type is not None:
        updates["type"] = body.type
    if body.validated is not None:
        updates["validated"] = body.validated
    rows = (
        get_db().table("weakness_record").update(updates)
        .eq("weakness_id", str(record_id)).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Record not found")
    return record_payload(rows[0])


@router.delete("/api/weakness-records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_record(record_id: UUID, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    rows = (
        get_db().table("weakness_record").delete()
        .eq("weakness_id", str(record_id)).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Record not found")
    return None
