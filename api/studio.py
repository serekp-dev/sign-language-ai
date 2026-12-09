"""Same-device communication capability and bounded ISL phrase inference."""

import json
import logging
import os
import time
from pathlib import Path
from pickle import UnpicklingError
from typing import Annotated

from anyio import CapacityLimiter, WouldBlock, fail_after, to_thread
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/studio")
logger = logging.getLogger(__name__)
inference_slots = CapacityLimiter(2)
MAX_BYTES = 350_000
FEATURES = 219
MIN_FRAMES = 8
MAX_FRAMES = 80
Value = Annotated[float, Field(strict=True, ge=-8, le=8, allow_inf_nan=False)]
Frame = Annotated[list[Value], Field(min_length=FEATURES, max_length=FEATURES)]


class Clip(BaseModel):
    frames: Annotated[list[Frame], Field(min_length=MIN_FRAMES, max_length=MAX_FRAMES)]


class PhraseResult(BaseModel):
    text: str | None
    score: float
    inference_ms: int


def checkpoint_path():
    location = os.getenv("STUDIO_SEQUENCE_MODEL")
    return Path(location) if location else None


@router.get("/capabilities")
def capabilities(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    path = checkpoint_path()
    return {
        "sign_language": "isl",
        "phrase_model_configured": bool(path and path.is_file()),
        "research_avatar": os.getenv("LOCAL_DEMO") == "1",
        "holistic_bundle_present": (
            request.app.state.web_build / "holistic_landmarker.task"
        ).is_file() or (
            os.getenv("LOCAL_DEMO") == "1"
            and (request.app.state.web_build.parent / "public" / "holistic_landmarker.task").is_file()
        ),
    }


@router.post("/recognize", response_model=PhraseResult)
async def recognize(request: Request, response: Response):
    path = checkpoint_path()
    if not path or not path.is_file():
        raise HTTPException(503, "No ISL phrase model is installed on this server.")
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(415, "Submit a JSON landmark clip.")
    raw = bytearray()
    try:
        with fail_after(10):
            async for chunk in request.stream():
                if len(raw) + len(chunk) > MAX_BYTES:
                    raise HTTPException(413, "The landmark clip exceeds the request limit.")
                raw.extend(chunk)
    except TimeoutError as error:
        raise HTTPException(408, "The landmark clip took too long to arrive.") from error
    try:
        clip = Clip.model_validate(json.loads(raw))
    except (ValueError, RecursionError) as error:
        raise HTTPException(422, "The landmark clip does not match the ISL feature format.") from error
    try:
        inference_slots.acquire_nowait()
    except WouldBlock as error:
        raise HTTPException(429, "The recognition service is busy. Try again.") from error
    try:
        began = time.perf_counter()
        try:
            from api.sequence import predict

            text, score = await to_thread.run_sync(predict, path, clip.frames)
        except (ImportError, OSError, ValueError, RuntimeError, EOFError, UnpicklingError) as error:
            logger.warning("studio_model_unavailable", extra={"error_type": type(error).__name__})
            raise HTTPException(503, "The configured ISL phrase model could not run.") from error
        elapsed_ms = round((time.perf_counter() - began) * 1000)
        logger.info("studio_recognized", extra={
            "frames": len(clip.frames), "inference_ms": elapsed_ms, "accepted": text is not None,
        })
        response.headers["Cache-Control"] = "no-store"
        return PhraseResult(text=text, score=score, inference_ms=elapsed_ms)
    finally:
        inference_slots.release()
