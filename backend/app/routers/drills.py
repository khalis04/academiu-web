"""Drills: create with AI, live check & 50:50 lifeline, submit and grade, list, detail, delete."""
import json
import random
from datetime import datetime, timezone
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field

from .. import ai, config
from ..db import get_db
from ..ratelimit import AI_LIMIT, limiter
from ..schemas import DrillSubmit
from ..scoring import apply_streaks, grade_answer, score_drill, tier_info
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/drills", tags=["drills"])

SESSION_COLS = (
    "session_id,user_id,season_id,subject_id,subtopic,format,file_names,timer_on,status,"
    "submitted_at,session_at,time_spent_seconds,correct_count,total_questions,score,"
    "stars_earned,star_delta,streak_event,note,mode,purpose"
)


class DrillAnswerCheck(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    question_id: UUID = Field(alias="questionId")
    answer: str = ""


class DrillFiftyFiftyRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    question_id: UUID = Field(alias="questionId")


def _find_correct_letter(question_row: dict) -> str | None:
    if question_row.get("format") != "MCQ":
        return None
    for letter in ("A", "B", "C", "D"):
        if question_row.get(f"option_{letter.lower()}") is None:
            continue
        if grade_answer("MCQ", letter, question_row["correct_answer"]):
            return letter
    return None


def _normalize_format(value: str) -> str:
    v = value.strip().lower()
    if v == "mcq":
        return "MCQ"
    if v in ("fill_blank", "fill-in-the-blank", "fill in the blank"):
        return "FILL_BLANK"
    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "format must be MCQ or Fill-in-the-Blank")


def _normalize_mode(value: str | None) -> str:
    v = (value or "").strip().lower()
    if v in ("boss", "raid", "boss_fight", "boss-fight", "dragon_raid", "dragon-raid"):
        return "boss_fight"
    return "classic"


def drill_payload(row: dict, subject_name: str = "") -> dict:
    mode = row.get("mode") or "classic"
    return {
        "id": row["session_id"],
        "date": row.get("submitted_at") or row.get("session_at"),
        "topic": subject_name,
        "subtopic": row.get("subtopic"),
        "fileName": row.get("file_names"),
        "format": row.get("format"),
        "mode": mode,
        "purpose": row.get("purpose") or ("boss" if mode == "boss_fight" else "practice"),
        "correct": row.get("correct_count"),
        "total": row.get("total_questions"),
        "score": row.get("score"),
        "starsEarned": row.get("stars_earned"),
        "starDelta": row.get("star_delta"),
        "streakEvent": row.get("streak_event"),
        "timeSpentSeconds": row.get("time_spent_seconds"),
    }


def _subject_name_map(db, user_id: str) -> dict:
    rows = db.table("subject").select("subject_id,name").eq("user_id", user_id).execute().data
    return {r["subject_id"]: r["name"] for r in rows}


def _load_config(db) -> dict:
    rows = db.table("system_config").select("pass_target,win_streak_trigger,loss_streak_trigger,min_questions,tiers").eq("id", 1).limit(1).execute().data
    if not rows:
        return {"pass_target": 60, "win_streak_trigger": 5, "loss_streak_trigger": 2, "min_questions": 10, "tiers": []}
    return {
        "pass_target": rows[0]["pass_target"],
        "win_streak_trigger": rows[0]["win_streak_trigger"],
        "loss_streak_trigger": rows[0]["loss_streak_trigger"],
        "min_questions": rows[0]["min_questions"],
        "tiers": rows[0]["tiers"],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
@limiter.limit(AI_LIMIT)
def create_drill(
    request: Request,
    subject_id: Annotated[str, Form(alias="subjectId")],
    format: Annotated[str, Form()],
    files: Annotated[list[UploadFile] | None, File()] = None,
    subtopic: Annotated[str, Form()] = "",
    timer_on: Annotated[bool, Form(alias="timerOn")] = False,
    mode: Annotated[str, Form()] = "classic",
    redo_drill_id: Annotated[str | None, Form(alias="redoDrillId")] = None,
    kept_previous_files: Annotated[str | None, Form(alias="keptPreviousFiles")] = None,
    user: Annotated[dict[str, Any], Depends(require_student)] = None,
) -> dict:
    db = get_db()
    fmt = _normalize_format(format)
    normalized_mode = _normalize_mode(mode)

    subject = (
        db.table("subject")
        .select("subject_id,name,season_id")
        .eq("subject_id", subject_id)
        .eq("user_id", user["user_id"])
        .limit(1)
        .execute()
        .data
    )
    if not subject:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subject not found")
    subject = subject[0]

    daily_cap = int(config.get("DAILY_DRILL_CAP", "30") or 0)
    if daily_cap > 0:
        start_of_day = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
        used_today = (
            db.table("practice_session")
            .select("session_id")
            .eq("user_id", user["user_id"])
            .gte("session_at", start_of_day)
            .execute()
            .data
        )
        if len(used_today) >= daily_cap:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Daily drill limit reached, try again tomorrow")

    material_map: dict[str, str] = {}

    # 1. Load kept materials from the previous drill (Redo mode)
    if redo_drill_id:
        prev_rows = (
            db.table("practice_session")
            .select("material_files")
            .eq("session_id", redo_drill_id)
            .eq("user_id", user["user_id"])
            .limit(1)
            .execute()
            .data
        )
        prev_materials = (prev_rows[0].get("material_files") or {}) if prev_rows else {}

        kept_names: list[str] | None = None
        if kept_previous_files:
            try:
                kept_names = json.loads(kept_previous_files)
            except json.JSONDecodeError:
                kept_names = None

        for name, text in prev_materials.items():
            if kept_names is None or name in kept_names:
                material_map[name] = text

    # 2. Read any newly uploaded files (same caps as read_uploaded, across the whole request)
    uploads = files or []
    if len(uploads) > ai.MAX_FILES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"At most {ai.MAX_FILES} files per request")
    remaining = ai.MAX_EXTRACT_CHARS
    for f in uploads:
        text = ai.read_uploaded([f])[: max(remaining, 0)]
        remaining = max(remaining - len(text), 0)
        if text.strip():
            material_map[f.filename or "Uploaded_Material"] = text

    material = "\n\n".join(t for t in material_map.values() if t.strip())[: ai.MAX_EXTRACT_CHARS]
    if not material.strip():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "No readable text found. Please attach study material.",
        )

    count = _load_config(db)["min_questions"]
    focus = subtopic.strip() or "Full Material Overview"
    questions = ai.generate_questions(material, subject["name"], focus, fmt, count)

    session = db.table("practice_session").insert({
        "session_id": str(uuid4()),
        "user_id": user["user_id"],
        "season_id": subject["season_id"],
        "subject_id": subject_id,
        "subtopic": focus,
        "format": fmt,
        "mode": normalized_mode,
        "file_names": ", ".join(material_map.keys()),
        "material_files": material_map,
        "timer_on": timer_on,
        "status": "in_progress",
        "purpose": "boss" if normalized_mode == "boss_fight" else "practice",
        "session_at": datetime.now(timezone.utc).isoformat(),
    }).execute().data[0]

    out = []
    for index, q in enumerate(questions):
        row = db.table("question").insert({
            "question_id": str(uuid4()),
            "user_id": user["user_id"],
            "session_id": session["session_id"],
            "question_subject": subject["name"],
            "skill_tested": q["skill_tested"],
            "question_text": q["question"],
            "option_a": q["options"][0] if q["options"] else None,
            "option_b": q["options"][1] if q["options"] else None,
            "option_c": q["options"][2] if q["options"] else None,
            "option_d": q["options"][3] if q["options"] else None,
            "correct_answer": q["correct_answer"],
            "format": fmt,
            "explanation": q["explanation"],
            "position": index,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute().data[0]
        item = {"id": row["question_id"], "question": row["question_text"]}
        if q["options"]:
            item["options"] = q["options"]
        out.append(item)

    return {"drillId": session["session_id"], "mode": normalized_mode, "questions": out}


@router.post("/{drill_id}/answer")
def check_drill_answer(
    drill_id: UUID,
    body: DrillAnswerCheck,
    user: Annotated[dict[str, Any], Depends(require_student)],
) -> dict:
    drill_id_str = str(drill_id)
    qid_str = str(body.question_id)
    db = get_db()

    session = (
        db.table("practice_session")
        .select("session_id,status")
        .eq("session_id", drill_id_str)
        .eq("user_id", user["user_id"])
        .limit(1)
        .execute()
        .data
    )
    if not session:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
    if session[0]["status"] != "in_progress":
        raise HTTPException(status.HTTP_409_CONFLICT, "Drill already submitted")

    q_rows = (
        db.table("question")
        .select("question_id,option_a,option_b,option_c,option_d,correct_answer,explanation,format")
        .eq("session_id", drill_id_str)
        .eq("question_id", qid_str)
        .limit(1)
        .execute()
        .data
    )
    if not q_rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    q = q_rows[0]

    # Return existing locked verdict if already answered (first choice wins)
    existing = (
        db.table("drill_answer_lock")
        .select("student_answer,is_correct")
        .eq("session_id", drill_id_str)
        .eq("question_id", qid_str)
        .limit(1)
        .execute()
        .data
    )
    if existing:
        row = existing[0]
        return {
            "questionId": qid_str,
            "studentAnswer": row["student_answer"],
            "isCorrect": row["is_correct"],
            "correctAnswer": q["correct_answer"],
            "correctLetter": _find_correct_letter(q),
            "explanation": q["explanation"],
            "locked": True,
        }

    ok = bool(grade_answer(q["format"], body.answer, q["correct_answer"]))
    try:
        db.table("drill_answer_lock").insert({
            "session_id": drill_id_str,
            "question_id": qid_str,
            "student_answer": body.answer,
            "is_correct": ok,
        }).execute()
    except Exception:
        # Handle rapid double-click racing the primary key constraint
        raced = (
            db.table("drill_answer_lock")
            .select("student_answer,is_correct")
            .eq("session_id", drill_id_str)
            .eq("question_id", qid_str)
            .limit(1)
            .execute()
            .data
        )
        if raced:
            row = raced[0]
            return {
                "questionId": qid_str,
                "studentAnswer": row["student_answer"],
                "isCorrect": row["is_correct"],
                "correctAnswer": q["correct_answer"],
                "correctLetter": _find_correct_letter(q),
                "explanation": q["explanation"],
                "locked": True,
            }
        raise

    return {
        "questionId": qid_str,
        "studentAnswer": body.answer,
        "isCorrect": ok,
        "correctAnswer": q["correct_answer"],
        "correctLetter": _find_correct_letter(q),
        "explanation": q["explanation"],
        "locked": False,
    }


@router.post("/{drill_id}/fifty-fifty")
def drill_fifty_fifty(
    drill_id: UUID,
    body: DrillFiftyFiftyRequest,
    user: Annotated[dict[str, Any], Depends(require_student)],
) -> dict:
    drill_id_str = str(drill_id)
    qid_str = str(body.question_id)
    db = get_db()

    session = (
        db.table("practice_session")
        .select("session_id,status,format")
        .eq("session_id", drill_id_str)
        .eq("user_id", user["user_id"])
        .limit(1)
        .execute()
        .data
    )
    if not session:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
    if session[0]["status"] != "in_progress":
        raise HTTPException(status.HTTP_409_CONFLICT, "Drill already submitted")
    if session[0]["format"] != "MCQ":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "50:50 is only available for MCQ drills")

    q_rows = (
        db.table("question")
        .select("question_id,option_a,option_b,option_c,option_d,correct_answer,format")
        .eq("session_id", drill_id_str)
        .eq("question_id", qid_str)
        .limit(1)
        .execute()
        .data
    )
    if not q_rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    q = q_rows[0]

    existing = (
        db.table("drill_lifeline")
        .select("question_id,eliminated_letters,eliminated_indices")
        .eq("session_id", drill_id_str)
        .limit(1)
        .execute()
        .data
    )
    if existing:
        if existing[0]["question_id"] == qid_str:
            return {
                "questionId": qid_str,
                "eliminatedLetters": existing[0]["eliminated_letters"],
                "eliminatedIndices": existing[0]["eliminated_indices"],
                "alreadyUsed": True,
            }
        raise HTTPException(status.HTTP_409_CONFLICT, "50:50 already used for this drill")

    wrong = [
        (idx, letter)
        for idx, letter in enumerate(("A", "B", "C", "D"))
        if q.get(f"option_{letter.lower()}") is not None
        and not grade_answer("MCQ", letter, q["correct_answer"])
    ]
    remove_count = min(2, max(0, len(wrong) - 1))
    picked = sorted(random.sample(wrong, remove_count), key=lambda pair: pair[0])
    eliminated_indices = [idx for idx, _ in picked]
    eliminated_letters = [letter for _, letter in picked]

    try:
        db.table("drill_lifeline").insert({
            "session_id": drill_id_str,
            "question_id": qid_str,
            "eliminated_letters": eliminated_letters,
            "eliminated_indices": eliminated_indices,
        }).execute()
    except Exception:
        raced = (
            db.table("drill_lifeline")
            .select("question_id,eliminated_letters,eliminated_indices")
            .eq("session_id", drill_id_str)
            .limit(1)
            .execute()
            .data
        )
        if raced and raced[0]["question_id"] == qid_str:
            return {
                "questionId": qid_str,
                "eliminatedLetters": raced[0]["eliminated_letters"],
                "eliminatedIndices": raced[0]["eliminated_indices"],
                "alreadyUsed": True,
            }
        if raced:
            raise HTTPException(status.HTTP_409_CONFLICT, "50:50 already used for this drill")
        raise

    return {
        "questionId": qid_str,
        "eliminatedLetters": eliminated_letters,
        "eliminatedIndices": eliminated_indices,
        "alreadyUsed": False,
    }


@router.post("/{drill_id}/submit")
def submit_drill(drill_id: UUID, body: DrillSubmit, user: Annotated[dict[str, Any], Depends(require_student)]) -> dict:
    drill_id = str(drill_id)
    db = get_db()
    session = db.table("practice_session").select(SESSION_COLS).eq("session_id", drill_id).eq("user_id", user["user_id"]).limit(1).execute().data
    if not session:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
    session = session[0]
    if session["status"] != "in_progress":
        raise HTTPException(status.HTTP_409_CONFLICT, "Drill already submitted")

    questions = (
        db.table("question")
        .select("question_id,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,format,skill_tested")
        .eq("session_id", drill_id).order("position").execute().data
    )

    answer_ids = [a.question_id for a in body.answers]
    if len(answer_ids) != len(set(answer_ids)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Duplicate answers are not allowed")
    if len(answer_ids) > len(questions):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Too many answers for this drill")

    given_by_id = {a.question_id: a.answer for a in body.answers}
    locked_rows = (
        db.table("drill_answer_lock")
        .select("question_id,student_answer")
        .eq("session_id", drill_id)
        .execute()
        .data
    )
    for lr in locked_rows:
        qid = lr["question_id"]
        if not str(given_by_id.get(qid, "")).strip():
            given_by_id[qid] = lr["student_answer"]

    attempts, review = [], []
    correct = 0
    wrong_by_skill: dict[str, int] = {}
    for q in questions:
        given = given_by_id.get(q["question_id"], "")
        ok = grade_answer(q["format"], given, q["correct_answer"])
        correct += int(ok)
        if not ok and q.get("skill_tested"):
            wrong_by_skill[q["skill_tested"]] = wrong_by_skill.get(q["skill_tested"], 0) + 1
        attempts.append({"questionId": q["question_id"], "studentAnswer": given, "isCorrect": ok})
        review.append({
            "questionId": q["question_id"],
            "question": q["question_text"],
            "options": [q["option_a"], q["option_b"], q["option_c"], q["option_d"]] if q["format"] == "MCQ" else None,
            "userAnswer": given,
            "correctAnswer": q["correct_answer"],
            "isCorrect": ok,
            "explanation": q["explanation"],
        })
    total = len(questions)

    cfg = _load_config(db)
    user_rows = db.table("users").select("total_stars,win_streak,loss_streak").eq("user_id", user["user_id"]).limit(1).execute().data
    stars = user_rows[0] if user_rows else {"total_stars": 0, "win_streak": 0, "loss_streak": 0}

    scored = score_drill(correct, total, cfg["pass_target"])
    streaks = apply_streaks(scored["stars_earned"], stars["win_streak"], stars["loss_streak"], cfg["win_streak_trigger"], cfg["loss_streak_trigger"])
    old_tier = tier_info(stars["total_stars"], cfg["tiers"])["tier"] if cfg["tiers"] else "Warrior"

    p_result = {
        "correctCount": correct,
        "totalQuestions": total,
        "score": scored["score"],
        "starsEarned": scored["stars_earned"],
        "starDelta": streaks["star_delta"],
        "streakEvent": streaks["streak_event"],
        "timeSpentSeconds": body.time_spent_seconds,
        "autoSubmitted": body.auto_submitted,
        "winStreak": streaks["win_streak"],
        "lossStreak": streaks["loss_streak"],
    }
    try:
        raw = db.rpc("submit_drill", {
            "p_user_id": user["user_id"],
            "p_session_id": drill_id,
            "p_attempts": attempts,
            "p_result": p_result,
        }).execute().data
    except Exception as exc:
        message = str(exc)
        if "DRILL_NOT_FOUND" in message:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
        if "DRILL_ALREADY_SUBMITTED" in message:
            raise HTTPException(status.HTTP_409_CONFLICT, "Drill already submitted")
        if "INVALID_QUESTION" in message:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid answers")
        raise

    updated = raw[0] if isinstance(raw, list) else raw
    new_total = updated.get("totalStars") if isinstance(updated, dict) else max(0, stars["total_stars"] + streaks["star_delta"])
    new_tier = tier_info(new_total, cfg["tiers"])["tier"] if cfg["tiers"] else "Warrior"

    # Best-effort: no-op until migration 004 adds the column.
    try:
        db.table("practice_session").update({"auto_submitted": body.auto_submitted}).eq("session_id", drill_id).execute()
    except Exception:
        pass

    # Save a weakness record for the skill with the most wrong answers (Phase 6, best-effort).
    if scored["score"] < cfg["pass_target"] and wrong_by_skill:
        skill = max(wrong_by_skill, key=wrong_by_skill.get)
        subject_rows = db.table("subject").select("name").eq("subject_id", session["subject_id"]).limit(1).execute().data
        try:
            db.table("weakness_record").insert({
                "weakness_id": str(uuid4()),
                "user_id": user["user_id"],
                "subject_name": subject_rows[0]["name"] if subject_rows else "",
                "type": skill,
                "validated": session.get("purpose") == "validation",
                "found_at": datetime.now(timezone.utc).isoformat(),
            }).execute()
        except Exception:
            pass

    return {
        "result": {
            "drillId": drill_id,
            "date": datetime.now(timezone.utc).isoformat(),
            "mode": session.get("mode") or "classic",
            "score": scored["score"],
            "correct": correct,
            "total": total,
            "starsEarned": scored["stars_earned"],
            "starDelta": streaks["star_delta"],
            "streakEvent": streaks["streak_event"],
            "timeSpentSeconds": body.time_spent_seconds,
            "totalStars": new_total,
            "tier": new_tier,
            "tierChanged": new_tier != old_tier,
            "oldTier": old_tier,
            "newTier": new_tier,
        },
        "review": review,
    }


@router.get("")
def list_drills(
    subject_id: str | None = Query(None, alias="subjectId"),
    season_id: str | None = Query(None, alias="seasonId"),
    user: Annotated[dict[str, Any], Depends(get_current_user)] = None,
) -> list[dict]:
    if user["is_guest"]:
        return []
    db = get_db()
    query = db.table("practice_session").select(SESSION_COLS).eq("user_id", user["user_id"]).order("submitted_at", desc=True)
    if subject_id:
        query = query.eq("subject_id", subject_id)
    if season_id:
        query = query.eq("season_id", season_id)
    rows = query.execute().data
    names = _subject_name_map(db, user["user_id"])
    return [drill_payload(r, names.get(r.get("subject_id"), "")) for r in rows]


@router.get("/{drill_id}")
def get_drill(drill_id: UUID, user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict:
    drill_id = str(drill_id)
    db = get_db()
    session = db.table("practice_session").select(SESSION_COLS).eq("session_id", drill_id).eq("user_id", user["user_id"]).limit(1).execute().data
    if not session or session[0]["status"] != "submitted":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
    session = session[0]

    questions = (
        db.table("question")
        .select("question_id,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,format")
        .eq("session_id", drill_id).order("position").execute().data
    )
    attempts = db.table("practice_attempt").select("question_id,student_answer,is_correct").eq("session_id", drill_id).execute().data

    names = _subject_name_map(db, user["user_id"])
    payload = drill_payload(session, names.get(session.get("subject_id"), ""))
    payload["questions"] = [
        {
            "id": q["question_id"],
            "question": q["question_text"],
            "options": [q["option_a"], q["option_b"], q["option_c"], q["option_d"]] if q["format"] == "MCQ" else None,
            "correctAnswer": q["correct_answer"],
            "explanation": q["explanation"],
        }
        for q in questions
    ]
    payload["attempts"] = attempts
    return payload


@router.delete("/{drill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_drill(drill_id: UUID, user: Annotated[dict[str, Any], Depends(require_student)]) -> None:
    rows = get_db().table("practice_session").delete().eq("session_id", str(drill_id)).eq("user_id", user["user_id"]).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drill not found")
    return None