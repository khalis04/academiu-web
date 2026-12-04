"""Rate limiter shared by the auth and AI endpoints."""
from slowapi import Limiter
from slowapi.util import get_remote_address

# shortcut: limits are keyed by client IP, not by user. If a single user ever needs to be
# isolated from a shared IP (NAT), swap this for a token-based key_func on the AI endpoints.
limiter = Limiter(key_func=get_remote_address)
