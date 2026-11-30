"""Supabase client. Lazy so /api/health works before .env is configured."""
from functools import lru_cache

from supabase import Client, create_client

from . import config


@lru_cache(maxsize=1)
def get_db() -> Client:
    return create_client(config.require("SUPABASE_URL"), config.require("SUPABASE_KEY"))
