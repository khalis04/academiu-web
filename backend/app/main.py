"""Academiu API entry point: CORS, rate limiting, error format, routers."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from . import config, observability, security
from .db import get_db
from .ratelimit import limiter
from .routers import (
    admin,
    auth,
    config as config_router,
    drills,
    friends,
    leaderboard,
    me,
    quests,
    reports,
    seasons,
    subjects,
    subtopics,
    weaknesses,
)

logger = logging.getLogger("academiu")

app = FastAPI(title="Academiu API", version="0.1.0")

app.state.limiter = limiter

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in config.get("FRONTEND_ORIGIN", "http://localhost:5173").split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SlowAPIMiddleware)


@app.on_event("startup")
def check_secret() -> None:
    observability.init_sentry()
    security.assert_secret_strong()


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(part) for part in first.get("loc", [])[1:]) or "request"
    return JSONResponse(status_code=422, content={"detail": f"{field}: {first.get('msg', 'invalid value')}"})


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(status_code=429, content={"detail": "Too many requests, please slow down"})


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


app.include_router(auth.router)
app.include_router(me.router)
app.include_router(config_router.router)
app.include_router(seasons.router)
app.include_router(subjects.router)
app.include_router(subtopics.router)
app.include_router(drills.router)
app.include_router(quests.router)
app.include_router(weaknesses.router)
app.include_router(reports.router)
app.include_router(leaderboard.router)
app.include_router(friends.router)
app.include_router(admin.router)


@app.get("/api/health")
@limiter.exempt
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/health/db")
def health_db() -> JSONResponse:
    try:
        get_db().table("system_config").select("id").eq("id", 1).limit(1).execute()
    except Exception:
        logger.exception("Health check: database unavailable")
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(status_code=200, content={"status": "ok"})