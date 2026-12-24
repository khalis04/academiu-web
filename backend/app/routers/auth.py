"""Email register/login, guest session and logout."""
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, status

from .. import security
from ..db import get_db
from ..ratelimit import LOGIN_LIMIT, PUBLIC_AUTH_LIMIT, REGISTER_LIMIT, limiter
from ..schemas import (
    AdminStepResponse,
    AdminVerifyRequest,
    AuthResponse,
    GoogleLoginRequest,
    LoginRequest,
    RegisterRequest,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

STUDENT_TTL = 8 * 60 * 60
ADMIN_TTL = 2 * 60 * 60
PENDING_TTL = 5 * 60

GUEST = {
    "user_name": "Guest Challenger",
    "user_email": "",
    "role": "student",
    "auth_provider": "guest",
    "is_guest": True,
}


def user_out(row: dict, is_guest: bool = False) -> dict:
    return {
        "name": row["user_name"],
        "email": row["user_email"],
        "role": row["role"],
        "is_guest": is_guest,
        "provider": row["auth_provider"],
    }


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(REGISTER_LIMIT)
def register(request: Request, body: RegisterRequest) -> dict:
    if security.maintenance_on():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")

    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a valid email address")
    if body.password != body.confirm_password:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Passwords do not match")

    db = get_db()
    existing = db.table("users").select("user_id").eq("user_email", email).limit(1).execute().data
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    try:
        row = db.table("users").insert({
            "user_id": str(uuid4()),
            "user_name": body.name.strip(),
            "user_email": email,
            "password_hash": security.hash_password(body.password),
            "role": "student",
            "status": "active",
            "auth_provider": "email",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute().data[0]
    except Exception as exc:
        message = str(exc).lower()
        if "duplicate" in message or "unique" in message:
            raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
        raise

    token = security.create_token(row["user_id"], "student", "full", STUDENT_TTL)
    return {"token": token, "user": user_out(row)}


@router.post("/login", response_model=AuthResponse | AdminStepResponse)
@limiter.limit(LOGIN_LIMIT)
def login(request: Request, body: LoginRequest) -> dict:
    email = body.email.strip().lower()
    db = get_db()
    rows = (
        db.table("users")
        .select("user_id,user_name,user_email,password_hash,role,status,auth_provider,token_version")
        .eq("user_email", email)
        .limit(1)
        .execute()
        .data
    )
    user = rows[0] if rows else None

    if not user or not security.verify_password(body.password, user["password_hash"]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if user["status"] == "suspended":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account suspended")
    if user["role"] != "admin" and security.maintenance_on():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")

    if user["role"] == "admin":
        pending = security.create_token(user["user_id"], "admin", "admin_pending", PENDING_TTL)
        return {"step": "google_required", "pending_token": pending}

    token = security.create_token(user["user_id"], "student", "full", STUDENT_TTL, user.get("token_version", 0))
    return {"token": token, "user": user_out(user)}


@router.post("/guest", response_model=AuthResponse)
@limiter.limit(PUBLIC_AUTH_LIMIT)
def guest(request: Request) -> dict:
    if security.maintenance_on():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")
    token = security.create_token("guest", "student", "guest", STUDENT_TTL)
    return {"token": token, "user": user_out(GUEST, is_guest=True)}


@router.post("/google", response_model=AuthResponse)
@limiter.limit(PUBLIC_AUTH_LIMIT)
def google_login(request: Request, body: GoogleLoginRequest) -> dict:
    claims = security.verify_google_token(body.id_token)
    email = (claims.get("email") or "").strip().lower()
    if "@" not in email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google token has no email")

    db = get_db()
    rows = (
        db.table("users")
        .select("user_id,user_name,user_email,role,status,auth_provider,token_version")
        .eq("user_email", email)
        .limit(1)
        .execute()
        .data
    )
    user = rows[0] if rows else None

    if user and user["role"] == "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account cannot sign in here")
    if user and user["status"] == "suspended":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account suspended")
    if security.maintenance_on():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")

    if not user:
        user = db.table("users").insert({
            "user_id": str(uuid4()),
            "user_name": claims.get("name") or email.split("@")[0],
            "user_email": email,
            "password_hash": None,
            "role": "student",
            "status": "active",
            "auth_provider": "google",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute().data[0]

    token = security.create_token(user["user_id"], "student", "full", STUDENT_TTL, user.get("token_version", 0))
    return {"token": token, "user": user_out(user)}


@router.post("/admin/google-verify", response_model=AuthResponse)
@limiter.limit(PUBLIC_AUTH_LIMIT)
def admin_google_verify(request: Request, body: AdminVerifyRequest) -> dict:
    pending = security.decode_token(body.pending_token)
    if pending.get("scope") != "admin_pending" or pending.get("role") != "admin":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Admin verification required")

    claims = security.verify_google_token(body.id_token)
    email = (claims.get("email") or "").strip().lower()

    db = get_db()
    rows = (
        db.table("users")
        .select("user_id,user_name,user_email,role,status,auth_provider,token_version")
        .eq("user_id", pending["sub"])
        .limit(1)
        .execute()
        .data
    )
    user = rows[0] if rows else None

    if not user or user["role"] != "admin":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Admin account not found")
    if user["status"] == "suspended":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account suspended")
    if email != user["user_email"].strip().lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Google account does not match the admin email")

    token = security.create_token(user["user_id"], "admin", "full", ADMIN_TTL, user.get("token_version", 0))
    return {"token": token, "user": user_out(user)}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout() -> None:
    return None
