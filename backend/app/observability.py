"""Error reporting: Sentry init, event scrubbing, rate-limited AI failure alerts."""
import logging
import time
from urllib.parse import urlparse

import sentry_sdk
from fastapi import HTTPException

from . import config

logger = logging.getLogger("academiu")

SKIP_STATUS = {400, 401, 403, 404, 409, 422, 429}
AI_REPORT_INTERVAL = 60.0
_last_ai_report = 0.0


def scrub_event(event: dict, hint: dict | None = None) -> dict | None:
    """Drop secrets/PII and expected client errors before the event leaves the app."""
    exc = None
    if hint and hint.get("exc_info"):
        exc = hint["exc_info"][1]
    if isinstance(exc, HTTPException) and exc.status_code in SKIP_STATUS:
        return None

    request = event.get("request")
    route = ""
    if isinstance(request, dict):
        url = request.get("url") or ""
        route = urlparse(url).path if url else ""
        request.pop("data", None)
        request.pop("cookies", None)
        headers = request.get("headers")
        if isinstance(headers, dict):
            for name in list(headers):
                if name.lower() in {"authorization", "cookie", "set-cookie", "proxy-authorization"}:
                    headers.pop(name, None)

    event.pop("user", None)
    tags = event.setdefault("tags", {})
    tags.setdefault("route", route or event.get("transaction") or "unknown")
    return event


def init_sentry() -> bool:
    dsn = config.get("SENTRY_DSN")
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=config.get("ENVIRONMENT") or "development",
        release=config.get("RELEASE") or None,
        traces_sample_rate=0.0,
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "stack_frame_variables": False,
        },
        before_send=scrub_event,
    )
    return True


def report_ai_failure(message: str) -> None:
    """Log and report an AI provider failure at most once per minute."""
    global _last_ai_report
    now = time.monotonic()
    if now - _last_ai_report < AI_REPORT_INTERVAL:
        return
    _last_ai_report = now
    logger.warning("AI failure: %s", message)
    if sentry_sdk.is_initialized():
        sentry_sdk.capture_message(message, level="error", tags={"ai_failure": True})
