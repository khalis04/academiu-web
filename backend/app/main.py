"""Academiu API entry point: CORS, error format, routers."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from . import config
from .ratelimit import limiter
from .routers import (
    admin,
    auth,
    config as config_router,
    drills,
    friends,
    leaderboard,
    me,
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
    allow_origins=[config.get("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
app.include_router(weaknesses.router)
app.include_router(reports.router)
app.include_router(leaderboard.router)
app.include_router(friends.router)
app.include_router(admin.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}