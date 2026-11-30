"""Exam results CRUDS (student registration module)."""
from typing import Annotated, Any
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..db import get_db
from ..schemas import ExamResultCreate
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/exam-results", tags=["exam-results"])

EXAM_COLS = "exam_id,subject_name,score,max_score,source,exam_date"


def exam_payload(r: dict) -> dict:
    return {
        "id": r["exam_id"],
        "subjectName": r["subject_name"],
        "score": r["score"],
        "maxScore": r["max_score"],
        "source": r["source"],
        "examDate": r["exam_date"],
    }


@router.get("")
def list_results(
    subject: str | None = Query(None),
    source: str | None = Query(None),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> list[dict]:
    if user["is_guest"]:
        return []
    rows = get_db().table("exam_result").select(EXAM_COLS).eq("user_id", user["user_id"]).execute().data
    if subject:
        rows = [r for r in rows if subject.lower() in (r.get("subject_name") or "").lower()]
    if source:
        rows = [r for r in rows if r.get("source") == source]
    return [exam_payload(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_result(body: ExamResultCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    row = get_db().table("exam_result").insert({
        "exam_id": str(uuid4()),
        "user_id": user["user_id"],
        "subject_name": body.subject_name.strip(),
        "score": body.score,
        "max_score": body.max_score,
        "source": body.source,
        "exam_date": body.exam_date,
    }).execute().data[0]
    return exam_payload(row)


@router.patch("/{exam_id}")
def update_result(exam_id: str, body: ExamResultCreate, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    rows = (
        get_db().table("exam_result").update({
            "subject_name": body.subject_name.strip(),
            "score": body.score,
            "max_score": body.max_score,
            "source": body.source,
            "exam_date": body.exam_date,
        })
        .eq("exam_id", exam_id).eq("user_id", user["user_id"]).execute().data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Exam result not found")
    return exam_payload(rows[0])


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_result(exam_id: str, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    rows = get_db().table("exam_result").delete().eq("exam_id", exam_id).eq("user_id", user["user_id"]).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Exam result not found")
    return None
