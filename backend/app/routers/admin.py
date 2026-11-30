"""Admin: users, telemetry, audit log and destructive actions. All require admin."""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status as http_status
from fastapi.responses import JSONResponse

from ..audit import write_audit
from ..db import get_db
from ..schemas import AdminUserUpdate
from ..scoring import tier_info
from ..security import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])

USER_COLS = "user_id,user_name,user_email,role,status,auth_provider,total_stars"


# shortcut: loads every user's rows and aggregates in Python instead of SQL.
# Fine for a class project; move to SQL aggregates if the user count grows large.
def _aggregate(db) -> dict:
    users = db.table("users").select(USER_COLS).execute().data
    sessions = db.table("practice_session").select("user_id,status,score").execute().data
    subjects = db.table("subject").select("user_id").execute().data
    seasons = db.table("season").select("user_id,name,is_current").execute().data
    tiers_row = db.table("system_config").select("tiers").eq("id", 1).limit(1).execute().data
    tiers = tiers_row[0]["tiers"] if tiers_row else []

    sessions_by_user: dict[str, list] = {}
    for s in sessions:
        sessions_by_user.setdefault(s["user_id"], []).append(s)
    subjects_by_user: dict[str, list] = {}
    for s in subjects:
        subjects_by_user.setdefault(s["user_id"], []).append(s)
    current_by_user: dict[str, dict] = {}
    for s in seasons:
        if s.get("is_current"):
            current_by_user[s["user_id"]] = s

    return {
        "users": users,
        "sessions": sessions,
        "sessions_by_user": sessions_by_user,
        "subjects_by_user": subjects_by_user,
        "current_by_user": current_by_user,
        "tiers": tiers,
    }


def _user_payload(user: dict, agg: dict) -> dict:
    stars = user.get("total_stars", 0)
    tier = tier_info(stars, agg["tiers"])["tier"] if agg["tiers"] else "Warrior"
    drills = agg["sessions_by_user"].get(user["user_id"], [])
    submitted = [d for d in drills if d.get("status") == "submitted"]
    avg = round(sum(d.get("score") or 0 for d in submitted) / len(submitted)) if submitted else None
    season = agg["current_by_user"].get(user["user_id"])
    return {
        "id": user["user_id"],
        "name": user["user_name"],
        "email": user["user_email"],
        "provider": user["auth_provider"],
        "role": user["role"],
        "status": user["status"],
        "stars": stars,
        "tier": tier,
        "drillCount": len(drills),
        "folderCount": len(agg["subjects_by_user"].get(user["user_id"], [])),
        "avgScore": avg,
        "seasonName": season["name"] if season else None,
    }


def audit_payload(r: dict) -> dict:
    return {
        "id": r["log_id"],
        "adminEmail": r["admin_email"],
        "action": r["action"],
        "details": r["details"],
        "severity": r["severity"],
        "timestamp": r["created_at"],
    }


def _wipe(db, user_id: str, delete_system_only: bool) -> None:
    db.table("practice_session").delete().eq("user_id", user_id).execute()
    db.table("subject").delete().eq("user_id", user_id).execute()
    db.table("season").delete().eq("user_id", user_id).execute()
    db.table("weakness_record").delete().eq("user_id", user_id).execute()
    if delete_system_only:
        db.table("exam_result").delete().eq("user_id", user_id).eq("source", "system").execute()
    else:
        db.table("exam_result").delete().eq("user_id", user_id).execute()


@router.get("/users")
def list_users(
    search: str | None = Query(None),
    role: str | None = Query(None),
    status: str | None = Query(None),
    admin: Annotated[dict[str, Any], Depends(require_admin)] = None,
) -> list[dict]:
    agg = _aggregate(get_db())
    out = []
    for u in agg["users"]:
        if search and search.lower() not in (u.get("user_name") or "").lower() and search.lower() not in (u.get("user_email") or "").lower():
            continue
        if role and u.get("role") != role:
            continue
        if status and u.get("status") != status:
            continue
        out.append(_user_payload(u, agg))
    return out


@router.patch("/users/{user_id}")
def update_user(user_id: str, body: AdminUserUpdate, admin: Annotated[dict[str, Any], Depends(require_admin)]) -> dict:
    db = get_db()
    target = db.table("users").select("user_id,user_name,user_email,role,status,auth_provider").eq("user_id", user_id).limit(1).execute().data
    if not target:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "User not found")
    target = target[0]

    if user_id == admin["user_id"] and (body.status == "suspended" or (body.role is not None and body.role != "admin")):
        raise HTTPException(http_status.HTTP_409_CONFLICT, "You cannot demote or suspend yourself")
    if body.role is not None and body.role != "admin" and target["role"] == "admin":
        admins = [u for u in db.table("users").select("user_id,role").execute().data if u.get("role") == "admin"]
        if len(admins) <= 1:
            raise HTTPException(http_status.HTTP_409_CONFLICT, "Cannot demote the last admin")

    updates = {}
    action = None
    if body.role is not None:
        updates["role"] = body.role
        action = "USER_PROMOTED" if body.role == "admin" else "USER_DEMOTED"
    if body.status is not None:
        updates["status"] = body.status
        action = "USER_SUSPENDED" if body.status == "suspended" else "USER_ACTIVATED"

    rows = db.table("users").update(updates).eq("user_id", user_id).execute().data
    write_audit(db, admin["user_id"], admin["user_email"], action, f"Changed {target['user_email']}", "warn")
    updated = rows[0] if rows else target
    return {"id": updated["user_id"], "name": updated["user_name"], "email": updated["user_email"],
            "role": updated["role"], "status": updated["status"], "provider": updated["auth_provider"]}


@router.post("/users/{user_id}/reset-progress", status_code=http_status.HTTP_204_NO_CONTENT)
def reset_progress(user_id: str, admin: Annotated[dict[str, Any], Depends(require_admin)]) -> None:
    db = get_db()
    target = db.table("users").select("user_id,user_email").eq("user_id", user_id).limit(1).execute().data
    if not target:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "User not found")
    _wipe(db, user_id, delete_system_only=True)
    db.table("users").update({"total_stars": 0, "win_streak": 0, "loss_streak": 0}).eq("user_id", user_id).execute()
    write_audit(db, admin["user_id"], admin["user_email"], "PROGRESS_RESET", f"Reset progress for {target[0]['user_email']}", "warn")
    return None


@router.delete("/users/{user_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_account(user_id: str, admin: Annotated[dict[str, Any], Depends(require_admin)]) -> None:
    if user_id == admin["user_id"]:
        raise HTTPException(http_status.HTTP_409_CONFLICT, "Cannot delete yourself")
    db = get_db()
    target = db.table("users").select("user_id,user_email").eq("user_id", user_id).limit(1).execute().data
    if not target:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "User not found")
    _wipe(db, user_id, delete_system_only=False)
    db.table("users").delete().eq("user_id", user_id).execute()
    write_audit(db, admin["user_id"], admin["user_email"], "ACCOUNT_DELETED", f"Deleted {target[0]['user_email']}", "danger")
    return None


@router.get("/telemetry")
def telemetry(admin: Annotated[dict[str, Any], Depends(require_admin)]) -> dict:
    agg = _aggregate(get_db())
    users = agg["users"]
    submitted = [s for s in agg["sessions"] if s.get("status") == "submitted" and s.get("score") is not None]
    tier_counts = [
        {"tier": t["name"], "count": sum(1 for u in users if tier_info(u.get("total_stars", 0), agg["tiers"])["tier"] == t["name"])}
        for t in agg["tiers"]
    ]
    return {
        "totalUsers": len(users),
        "studentCount": sum(1 for u in users if u.get("role") == "student"),
        "adminCount": sum(1 for u in users if u.get("role") == "admin"),
        "suspendedCount": sum(1 for u in users if u.get("status") == "suspended"),
        "totalDrills": len(agg["sessions"]),
        "platformAvg": round(sum(s["score"] for s in submitted) / len(submitted)) if submitted else None,
        "tierCounts": tier_counts,
    }


@router.get("/audit-logs")
def audit_logs(search: str | None = Query(None), admin: Annotated[dict[str, Any], Depends(require_admin)] = None) -> list[dict]:
    rows = get_db().table("audit_log").select("*").order("created_at", desc=True).limit(150).execute().data
    if search:
        needle = search.lower()
        rows = [
            r for r in rows
            if needle in (r.get("action") or "").lower()
            or needle in (r.get("details") or "").lower()
            or needle in (r.get("admin_email") or "").lower()
        ]
    return [audit_payload(r) for r in rows]


@router.get("/audit-logs/export")
def audit_export(admin: Annotated[dict[str, Any], Depends(require_admin)]) -> JSONResponse:
    rows = get_db().table("audit_log").select("*").order("created_at", desc=True).execute().data
    return JSONResponse(
        content=[audit_payload(r) for r in rows],
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="audit-logs.json"'},
    )
