"""Public test entry point, isolated from the account/database application."""
from pathlib import Path
import time

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api.calls import authorize_call, check_origin, reserve_translation, router as call_router
from api.recognition import router as recognition_router
from api.signing import router as signing_router

app = FastAPI(title="ISL Connect call test", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "*.trycloudflare.com", "testserver"])
app.include_router(call_router, dependencies=[Depends(check_origin)])


async def signing_access(request: Request, participant=Depends(authorize_call)):
    if request.method == "POST" and request.url.path == "/v1/signing/translate":
        reserve_translation(participant)
    return participant


async def recognition_access(participant=Depends(authorize_call)):
    stamp = time.time()
    while participant.recognitions and participant.recognitions[0] < stamp - 60:
        participant.recognitions.popleft()
    if len(participant.recognitions) >= 180:
        from fastapi import HTTPException
        raise HTTPException(429, "Recognition is busy. Pause and try again shortly.")
    participant.recognitions.append(stamp)
    return participant


app.include_router(signing_router, dependencies=[Depends(check_origin), Depends(signing_access)])
app.include_router(recognition_router, dependencies=[Depends(check_origin), Depends(recognition_access)])
web_build = Path(__file__).resolve().parents[1] / "apps" / "web" / "dist"


@app.get("/")
def index(request: Request):
    return FileResponse(web_build / "index.html")


@app.get("/health")
def health():
    return {"status": "ok"}


app.mount("/", StaticFiles(directory=web_build), name="web")
