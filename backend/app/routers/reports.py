"""Read-only reports. Percentages are computed on read, never stored."""
from typing import Annotated, Any

from fastapi import APIRouter, Depends

from ..db import get_db
from ..security import get_current_user

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _accuracy(d: dict) -> int:
    total = d.get("total_questions") or 0
    if not total:
        return 0
    return round((d.get("correct_count") or 0) / total * 100)


def _subject_names(db, user_id: str) -> dict:
    rows = db.table("subject").select("subject_id,name").eq("user_id", user_id).execute().data
    return {r["subject_id"]: r["name"] for r in rows}


@router.get("/performance")
def performance(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict:
    if user["is_guest"]:
        return {"scoresOverTime": [], "weakAreas": [], "accuracyByDay": [], "accuracyBySubject": []}

    db = get_db()
    drills = (
        db.table("practice_session")
        .select("subject_id,submitted_at,score,correct_count,total_questions")
        .eq("user_id", user["user_id"]).eq("status", "submitted").execute().data
    )
    names = _subject_names(db, user["user_id"])
    pass_target = db.table("system_config").select("pass_target").eq("id", 1).limit(1).execute().data
    pass_target = pass_target[0]["pass_target"] if pass_target else 60

    scores_over_time = [{"date": d.get("submitted_at"), "score": d.get("score")} for d in drills]

    subject_scores: dict[str, list] = {}
    subject_correct: dict[str, int] = {}
    subject_total: dict[str, int] = {}
    day_accuracy: dict[str, list] = {}
    for d in drills:
        name = names.get(d.get("subject_id"), "")
        subject_scores.setdefault(name, []).append(float(d.get("score") or 0))
        subject_correct[name] = subject_correct.get(name, 0) + (d.get("correct_count") or 0)
        subject_total[name] = subject_total.get(name, 0) + (d.get("total_questions") or 0)
        day = (d.get("submitted_at") or "")[:10]
        day_accuracy.setdefault(day, []).append(_accuracy(d))

    weak_areas = [
        {"subject": name, "avgScore": round(sum(scores) / len(scores))}
        for name, scores in subject_scores.items()
        if (sum(scores) / len(scores)) < pass_target
    ]
    accuracy_by_day = [{"date": day, "accuracy": round(sum(v) / len(v))} for day, v in day_accuracy.items()]
    accuracy_by_subject = [
        {"subject": name, "accuracy": round(subject_correct[name] / subject_total[name] * 100) if subject_total.get(name) else 0}
        for name in subject_scores
    ]

    return {
        "scoresOverTime": scores_over_time,
        "weakAreas": weak_areas,
        "accuracyByDay": accuracy_by_day,
        "accuracyBySubject": accuracy_by_subject,
    }


@router.get("/achievement")
def achievement(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> list[dict]:
    if user["is_guest"]:
        return []
    rows = (
        get_db().table("exam_result")
        .select("subject_name,score,max_score,source")
        .eq("user_id", user["user_id"]).execute().data
    )
    by_subject: dict[str, dict] = {}
    for r in rows:
        pct = (float(r["score"]) / float(r["max_score"]) * 100) if r.get("max_score") else 0
        bucket = by_subject.setdefault(r["subject_name"], {"previous": [], "system": []})
        if r["source"] in bucket:
            bucket[r["source"]].append(pct)

    out = []
    for subject, bucket in by_subject.items():
        previous = round(sum(bucket["previous"]) / len(bucket["previous"])) if bucket["previous"] else None
        system = round(sum(bucket["system"]) / len(bucket["system"])) if bucket["system"] else None
        out.append({
            "subject": subject,
            "previousPercentage": previous,
            "systemPercentage": system,
            "difference": (previous - system) if previous is not None and system is not None else None,
        })
    return out
