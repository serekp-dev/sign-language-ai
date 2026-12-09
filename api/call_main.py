"""Video calls, isolated from the account and model-serving application."""
import os
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi import Path as PathParameter
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api.calls import authorize_call, check_origin, router as call_router
from api.call_config import configured_origin
from api.signing import router as signing_router

app = FastAPI(title="ISL Connect video calls", docs_url=None, redoc_url=None, openapi_url=None)
public = configured_origin()
hosts = ["localhost", "127.0.0.1", "*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok-free.dev",
         "*.ngrok.app", "*.ngrok.dev", "*.ngrok.io", "testserver"]
if public:
    hosts.append(public.hostname)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)
app.include_router(call_router, dependencies=[Depends(check_origin)])
app.include_router(signing_router, dependencies=[Depends(check_origin), Depends(authorize_call)])
web_build = Path(os.environ["CALL_WEB_BUILD"]) if os.getenv("CALL_WEB_BUILD") else (
    Path(__file__).resolve().parents[1] / "apps" / "web" / "dist"
)
public_workspace = os.getenv("PUBLIC_WORKSPACE") == "1"


def call_page():
    return FileResponse(web_build / "index.html", headers={
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex",
    })


@app.get("/")
def index(request: Request):
    query = request.query_params
    if "call" in query:
        return call_page()
    if public_workspace and any(key in query for key in ("studio", "accounts", "invite")):
        return call_page()
    return RedirectResponse("/?studio=1" if public_workspace else "/?call=1")


@app.get("/join/{room}")
def join_page(room: Annotated[str, PathParameter(pattern=r"^[A-Za-z0-9_-]{32}$")]):
    return call_page()


@app.get("/health")
def health():
    return {"status": "ok", "workspace": public_workspace}


app.mount("/assets", StaticFiles(directory=web_build / "assets"), name="call-assets")

if public_workspace:
    if not os.getenv("DATABASE_URL") or os.getenv("LOCAL_DEMO") != "0" or os.getenv("SECURE_COOKIES") != "1":
        raise RuntimeError("Public workspace sharing requires a database, secure cookies and LOCAL_DEMO=0.")
    if not os.getenv("CALL_WEB_BUILD") or any(
        path.suffix in {".task", ".pth", ".pt", ".onnx", ".ckpt", ".safetensors"}
        for path in web_build.iterdir()
    ):
        raise RuntimeError("Serve a clean public build without local model bundles.")
    os.environ["APP_WEB_BUILD"] = str(web_build)
    from api.main import app as workspace_app

    @app.get("/video-call")
    def video_call():
        return RedirectResponse("/?call=1", headers={"Cache-Control": "no-store"})

    app.mount("/", workspace_app)
