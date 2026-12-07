"""Public test entry point, isolated from the account/database application."""
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api.calls import authorize_call, check_origin, router as call_router
from api.signing import router as signing_router

app = FastAPI(title="ISL Connect call test", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "*.trycloudflare.com", "testserver"])
app.include_router(call_router, dependencies=[Depends(check_origin)])
app.include_router(signing_router, dependencies=[Depends(check_origin), Depends(authorize_call)])
web_build = Path(__file__).resolve().parents[1] / "apps" / "web" / "dist"


@app.get("/")
def index(request: Request):
    if "call" not in request.query_params:
        return RedirectResponse("/?call=1")
    return FileResponse(web_build / "index.html")


@app.get("/health")
def health():
    return {"status": "ok"}


app.mount("/", StaticFiles(directory=web_build), name="web")
