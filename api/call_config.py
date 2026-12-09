"""Connect the workspace to a separately served video-call origin."""

import os
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
QUICK_TUNNEL_FILE = ROOT / ".cache" / "public-call-origin"
QUICK_TUNNEL = re.compile(r"https://[a-z0-9-]+\.(?:trycloudflare\.com|ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))")


def configured_origin():
    value = os.getenv("CALL_PUBLIC_ORIGIN", "").strip()
    if not value:
        return None
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.path not in ("", "/") or url.query or url.fragment):
        raise ValueError("CALL_PUBLIC_ORIGIN must be a public HTTPS origin.")
    return url


def call_destination(local_request):
    public = configured_origin()
    if public:
        return f"{public.scheme}://{public.netloc}/?call=1"
    if not local_request:
        return None
    try:
        quick_tunnel = QUICK_TUNNEL_FILE.read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        quick_tunnel = ""
    if QUICK_TUNNEL.fullmatch(quick_tunnel):
        return quick_tunnel + "/?call=1"
    return "http://localhost:5174/?call=1"
