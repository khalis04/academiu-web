"""Friend Management: search by username/friend code, send/accept requests, list friends."""
import re
from datetime import datetime, timezone
from typing import Annotated, Any
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from ..db import get_db
from ..scoring import tier_info
from ..security import get_current_user, require_student

router = APIRouter(prefix="/api/friends", tags=["friends"])

FALLBACK_TIERS = [
    {"name": "Warrior", "min": 0},
    {"name": "Elite", "min": 15},
    {"name": "Master", "min": 30},
    {"name": "Grandmaster", "min": 45},
    {"name": "Epic", "min": 60},
    {"name": "Legend", "min": 75},
    {"name": "Mythic", "min": 100},
]


class FriendRequestCreate(BaseModel):
    identifier: str  # Username, Friend Code (CLUTCH-XXXXX), or user_id


def _load_tiers(db) -> list[dict]:
    rows = db.table("system_config").select("tiers").eq("id", 1).limit(1).execute().data
    return (rows[0].get("tiers") if rows else None) or FALLBACK_TIERS


def _format_profile(row: dict, tiers: list[dict], extra: dict | None = None) -> dict:
    stars = row.get("total_stars") or 0
    data = {
        "user_id": row["user_id"],
        "username": row["user_name"],
        "friend_code": row.get("friend_code") or "",
        "rank_tier": tier_info(stars, tiers)["tier"],
        "stars": stars,
        "current_streak": row.get("win_streak") or 0,
    }
    if extra:
        data.update(extra)
    return data


@router.get("")
def list_friends(
    user: Annotated[dict[str, Any], Depends(get_current_user)],
) -> dict:
    """Returns current user's friend code, accepted friends, incoming requests, and outgoing requests."""
    if not user or user.get("is_guest") or not user.get("user_id"):
        return {
            "friend_code": "",
            "friends": [],
            "incoming_requests": [],
            "outgoing_requests": [],
        }

    db = get_db()
    uid = user["user_id"]
    tiers = _load_tiers(db)

    me_rows = db.table("users").select("friend_code").eq("user_id", uid).limit(1).execute().data
    my_code = (me_rows[0].get("friend_code") if me_rows else "") or ""

    rows = (
        db.table("friendships")
        .select("*")
        .or_(f"requester_id.eq.{uid},addressee_id.eq.{uid}")
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )

    other_ids = list({
        r["addressee_id"] if r["requester_id"] == uid else r["requester_id"]
        for r in rows
    })

    profiles_by_id: dict[str, dict] = {}
    if other_ids:
        u_rows = (
            db.table("users")
            .select("user_id,user_name,friend_code,total_stars,win_streak")
            .in_("user_id", other_ids)
            .execute()
            .data
            or []
        )
        profiles_by_id = {u["user_id"]: u for u in u_rows}

    friends, incoming, outgoing = [], [], []
    for r in rows:
        is_requester = r["requester_id"] == uid
        other_id = r["addressee_id"] if is_requester else r["requester_id"]
        profile = profiles_by_id.get(other_id)
        if not profile:
            continue

        item = _format_profile(profile, tiers, {"friendship_id": r["friendship_id"]})
        if r["status"] == "ACCEPTED":
            friends.append(item)
        elif is_requester:
            outgoing.append(item)
        else:
            incoming.append(item)

    friends.sort(key=lambda x: (-x["stars"], -x["current_streak"], x["username"].lower()))

    return {
        "friend_code": my_code,
        "friends": friends,
        "incoming_requests": incoming,
        "outgoing_requests": outgoing,
    }


@router.get("/search")
def search_students(
    q: str = Query(..., min_length=2, max_length=50),
    user: Annotated[dict[str, Any], Depends(require_student)] = None,
) -> list[dict]:
    """Search students by username or short friend code."""
    db = get_db()
    uid = user["user_id"]
    # Strip PostgREST filter syntax / LIKE wildcards from user input.
    term = re.sub(r"[^A-Za-z0-9 @._-]", "", q.strip())
    if len(term) < 2:
        return []

    tiers = _load_tiers(db)

    candidates = (
        db.table("users")
        .select("user_id,user_name,friend_code,total_stars,win_streak")
        .eq("role", "student")
        .neq("user_id", uid)
        .or_(f"user_name.ilike.%{term}%,friend_code.ilike.%{term}%")
        .limit(10)
        .execute()
        .data
        or []
    )

    if not candidates:
        return []

    rel_rows = (
        db.table("friendships")
        .select("friendship_id,requester_id,addressee_id,status")
        .or_(f"requester_id.eq.{uid},addressee_id.eq.{uid}")
        .execute()
        .data
        or []
    )

    rel_map: dict[str, dict] = {}
    for r in rel_rows:
        other_id = r["addressee_id"] if r["requester_id"] == uid else r["requester_id"]
        if r["status"] == "ACCEPTED":
            rel_state = "ACCEPTED"
        elif r["requester_id"] == uid:
            rel_state = "PENDING_SENT"
        else:
            rel_state = "PENDING_RECEIVED"
        rel_map[other_id] = {"relationship": rel_state, "friendship_id": r["friendship_id"]}

    results = []
    for c in candidates:
        rel = rel_map.get(c["user_id"], {"relationship": "NONE", "friendship_id": None})
        results.append(_format_profile(c, tiers, rel))

    return results


@router.post("/request", status_code=status.HTTP_201_CREATED)
def send_friend_request(
    body: FriendRequestCreate,
    user: Annotated[dict[str, Any], Depends(require_student)],
) -> dict:
    """Send a friend request using a Friend Code, Username, or user_id."""
    db = get_db()
    uid = user["user_id"]
    ident = body.identifier.strip()
    if not ident:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a username or friend code")

    # Match by friend_code first (exact case-insensitive), then username, then user_id
    target_rows = (
        db.table("users")
        .select("user_id,user_name,role")
        .eq("role", "student")
        .ilike("friend_code", ident)
        .limit(1)
        .execute()
        .data
    )
    if not target_rows:
        target_rows = (
            db.table("users")
            .select("user_id,user_name,role")
            .eq("role", "student")
            .ilike("user_name", ident)
            .limit(1)
            .execute()
            .data
        )
    if not target_rows and len(ident) == 36:
        target_rows = (
            db.table("users")
            .select("user_id,user_name,role")
            .eq("role", "student")
            .eq("user_id", ident)
            .limit(1)
            .execute()
            .data
        )

    if not target_rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found. Check the username or Friend Code.")

    target = target_rows[0]
    target_id = target["user_id"]
    if target_id == uid:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot add yourself as a friend")

    existing = (
        db.table("friendships")
        .select("*")
        .or_(
            f"and(requester_id.eq.{uid},addressee_id.eq.{target_id}),"
            f"and(requester_id.eq.{target_id},addressee_id.eq.{uid})"
        )
        .limit(1)
        .execute()
        .data
    )

    if existing:
        row = existing[0]
        if row["status"] == "ACCEPTED":
            raise HTTPException(status.HTTP_409_CONFLICT, "You are already friends")
        if row["requester_id"] == uid:
            raise HTTPException(status.HTTP_409_CONFLICT, "Friend request already sent")
        # If the other user already sent a request to us, auto-accept it!
        updated = (
            db.table("friendships")
            .update({"status": "ACCEPTED", "updated_at": datetime.now(timezone.utc).isoformat()})
            .eq("friendship_id", row["friendship_id"])
            .execute()
            .data[0]
        )
        return {"status": "ACCEPTED", "friendship_id": updated["friendship_id"]}

    created = (
        db.table("friendships")
        .insert({
            "friendship_id": str(uuid4()),
            "requester_id": uid,
            "addressee_id": target_id,
            "status": "PENDING",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .execute()
        .data[0]
    )
    return {"status": "PENDING", "friendship_id": created["friendship_id"]}


@router.post("/{friendship_id}/accept")
def accept_friend_request(
    friendship_id: str,
    user: Annotated[dict[str, Any], Depends(require_student)],
) -> dict:
    """Accept an incoming friend request."""
    db = get_db()
    uid = user["user_id"]

    rows = (
        db.table("friendships")
        .select("*")
        .eq("friendship_id", friendship_id)
        .eq("addressee_id", uid)
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Friend request not found")

    db.table("friendships").update({
        "status": "ACCEPTED",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).eq("friendship_id", friendship_id).execute()

    return {"status": "ACCEPTED", "friendship_id": friendship_id}


@router.delete("/{friendship_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_friendship(
    friendship_id: str,
    user: Annotated[dict[str, Any], Depends(require_student)],
) -> None:
    """Decline/cancel a request or remove an existing friend."""
    db = get_db()
    uid = user["user_id"]

    rows = (
        db.table("friendships")
        .select("friendship_id")
        .eq("friendship_id", friendship_id)
        .or_(f"requester_id.eq.{uid},addressee_id.eq.{uid}")
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Friend record not found")

    db.table("friendships").delete().eq("friendship_id", friendship_id).execute()
    return None