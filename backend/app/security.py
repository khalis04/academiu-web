"""JWT, bcrypt and the auth dependencies used by every protected route."""
import time
from typing import Annotated, Any

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from . import config
from .db import get_db

ALGORITHM = "HS256"
MIN_SECRET_LENGTH = 32

# scopes: "full" (normal session), "guest" (no users row), "admin_pending" (step 1 passed, step 2 pending)
bearer = HTTPBearer(auto_error=False)


def assert_secret_strong() -> None:
    """Fail closed at startup: a short signing key is not a real key."""
    secret = config.require("JWT_SECRET")
    if len(secret) < MIN_SECRET_LENGTH:
        raise RuntimeError(
            f"JWT_SECRET must be at least {MIN_SECRET_LENGTH} characters; "
            "generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
        )


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    # bcrypt 5 raises above 72 bytes; treat an oversized guess as wrong instead of a 500.
    if not password_hash or len(password.encode()) > 72:
        return False
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def create_token(sub: str, role: str, scope: str, expires_in: int, token_version: int = 0) -> str:
    now = int(time.time())
    payload = {"sub": sub, "role": role, "scope": scope, "tv": token_version, "iat": now, "exp": now + expires_in}
    return jwt.encode(payload, config.require("JWT_SECRET"), algorithm=ALGORITHM)


def decode_token(token: str) -> dict[str, Any]:
    try:
        return jwt.decode(
            token,
            config.require("JWT_SECRET"),
            algorithms=[ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")


def verify_google_token(token: str) -> dict[str, Any]:
    client_id = config.get("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Google sign-in is not configured")
    try:
        claims = google_id_token.verify_oauth2_token(
            token, google_requests.Request(), audience=client_id
        )
    except ValueError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid Google token")
    except google_exceptions.GoogleAuthError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Google sign-in is unavailable, try again")
    if not claims.get("email_verified"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Google email is not verified")
    return claims


def get_claims(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> dict[str, Any]:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    return decode_token(credentials.credentials)


def maintenance_on() -> bool:
    rows = get_db().table("system_config").select("maintenance_mode").eq("id", 1).limit(1).execute().data
    return bool(rows and rows[0]["maintenance_mode"])


def get_current_user(claims: Annotated[dict[str, Any], Depends(get_claims)]) -> dict[str, Any]:
    if claims.get("scope") == "guest":
        if maintenance_on():
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")
        return {
            "user_id": None,
            "user_name": "Guest Challenger",
            "user_email": "",
            "role": "student",
            "status": "active",
            "auth_provider": "guest",
            "is_guest": True,
        }
    if claims.get("scope") != "full":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token is not complete")

    rows = (
        get_db()
        .table("users")
        .select("user_id,user_name,user_email,role,status,auth_provider,token_version")
        .eq("user_id", claims["sub"])
        .limit(1)
        .execute()
        .data
    )
    if not rows:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account not found")
    user = rows[0]
    if int(claims.get("tv", 0)) != int(user.get("token_version", 0)):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, sign in again")
    if user["status"] == "suspended":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account suspended")
    if user["role"] != "admin" and maintenance_on():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Maintenance mode is on")
    return {**user, "is_guest": False}


def require_admin(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict[str, Any]:
    if user.get("role") != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return user


def require_student(user: Annotated[dict[str, Any], Depends(get_current_user)]) -> dict[str, Any]:
    if user.get("is_guest"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Guests cannot save data")
    return user
