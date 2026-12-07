"""Local bridge to the public SignPlug research service.

Only the sentence submitted by the user is forwarded.
Signing assets remain hosted by SignPlug and are fetched on demand.
"""
import math

import httpx
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/signing")
UPSTREAM = "https://preon.iiit.ac.in/signplug"


class Sentence(BaseModel):
    sentence: str = Field(min_length=1, max_length=300)


async def upstream(path, *, sentence=None):
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            if sentence is None:
                response = await client.get(UPSTREAM + path)
            else:
                response = await client.post(UPSTREAM + path, json={"sentence": sentence})
            response.raise_for_status()
            return response
    except httpx.HTTPError as error:
        raise HTTPException(502, "The signing service is unavailable. Try again shortly.") from error


@router.get("/avatar")
async def avatar():
    response = await upstream("/assets/finalclothedmale.glb")
    return Response(response.content, media_type="model/gltf-binary",
                    headers={"Cache-Control": "private, max-age=3600"})


def motion_response(response):
    try:
        data = response.json()
        frames = data["frames"]
        fps = data["fps"]
        if not isinstance(frames, list) or not frames or len(frames) > 9000 or not 1 <= fps <= 120:
            raise ValueError("Invalid motion duration")
        for frame in frames:
            if not isinstance(frame, dict):
                raise ValueError("Invalid frame")
            for name, quaternion in frame.items():
                if len(name) > 80 or len(quaternion) != 4 or not all(math.isfinite(v) for v in quaternion):
                    raise ValueError("Invalid joint rotation")
        return {"frames": frames, "fps": fps, "items": data.get("items", []),
                "gloss": data.get("gloss", ""), "total_frames": len(frames)}
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(502, "The service could not create a signing sequence for this text.") from error


@router.get("/rest")
async def rest():
    response = await upstream("/api/rest_pose")
    return motion_response(response)


@router.post("/translate")
async def translate(body: Sentence):
    sentence = body.sentence.strip()
    if not sentence:
        raise HTTPException(422, "Enter a sentence to sign.")
    return motion_response(await upstream("/api/translate", sentence=sentence))
