"""AI-driven subtopic detection and verification."""
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status

from .. import ai
from ..ratelimit import AI_LIMIT, limiter
from ..security import require_student

router = APIRouter(prefix="/api/subtopics", tags=["subtopics"])


@router.post("/detect")
@limiter.limit(AI_LIMIT)
def detect(
    request: Request,
    files: Annotated[list[UploadFile], File(...)],
    subject: str | None = Form(None),
    user: Annotated[dict[str, Any], Depends(require_student)] = None,
) -> dict:
    material = ai.read_uploaded(files)
    if not material.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "No readable text found in the files")
    return {"subtopics": ai.detect_subtopics(material)}


@router.post("/verify")
@limiter.limit(AI_LIMIT)
def verify(
    request: Request,
    files: Annotated[list[UploadFile], File(...)],
    subtopic: Annotated[str, Form(...)],
    user: Annotated[dict[str, Any], Depends(require_student)] = None,
) -> dict:
    material = ai.read_uploaded(files)
    if not material.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "No readable text found in the files")
    return ai.verify_subtopic(material, subtopic.strip())
