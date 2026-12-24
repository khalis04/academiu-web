"""Rate limiting shared by every route.

Limits are settings (backend/.env) so a deployment can tune them without code
changes. The default limit applies to every route through SlowAPIMiddleware;
the tight limits are attached to the routes that need them.
"""
from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from . import config, security


def client_key(request: Request) -> str:
    """A verified user id when the Bearer token is valid, otherwise the client IP.

    Never trust an unverified token: an attacker could send someone else's sub
    and land in their bucket. Guest and pending-admin tokens stay on the IP key.
    """
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        token = header[7:].strip()
        if token:
            try:
                claims = security.decode_token(token)
            except Exception:
                claims = None
            sub = (claims or {}).get("sub")
            if sub and claims.get("scope") == "full" and sub != "guest":
                return f"user:{sub}"
    return get_remote_address(request)


limiter = Limiter(
    key_func=client_key,
    default_limits=[config.get("RATE_DEFAULT", "120/minute")],
)

LOGIN_LIMIT = config.get("RATE_LOGIN", "5/minute")
REGISTER_LIMIT = config.get("RATE_REGISTER", "5/minute")
PASSWORD_LIMIT = config.get("RATE_PASSWORD", "5/minute")
PUBLIC_AUTH_LIMIT = config.get("RATE_PUBLIC_AUTH", "20/minute")
AI_LIMIT = config.get("RATE_AI", "10/minute")
