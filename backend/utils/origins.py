"""Which browser origins may talk to this API.

CORS alone isn't enough: it stops another site reading a response, but a
cross-site upload is still sent and processed. So requests from an unlisted
origin are refused outright, and unlisted Host headers are refused to stop
DNS rebinding. Hosting Prism elsewhere? Set PRISM_ALLOWED_ORIGINS to a
comma-separated list, e.g. https://prism.example.com
"""
import os
from urllib.parse import urlparse

from starlette.responses import JSONResponse

# FastAPI serving the built UI, and the Vite dev server.
DEFAULT_ORIGINS = [
    "http://localhost:8000", "http://127.0.0.1:8000",
    "http://localhost:5173", "http://127.0.0.1:5173",
]


def allowed_origins() -> list:
    extra = os.getenv("PRISM_ALLOWED_ORIGINS", "").split(",")
    return DEFAULT_ORIGINS + [o.strip().rstrip("/") for o in extra if o.strip()]


def allowed_hosts(origins: list) -> list:
    return sorted({urlparse(o).hostname for o in origins})


class OriginGuard:
    """Refuse any request that a browser sent from an origin not on the list."""

    def __init__(self, app, origins: list):
        self.app = app
        self.origins = set(origins)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            origin = dict(scope["headers"]).get(b"origin")
            if origin is not None and origin.decode("latin-1") not in self.origins:
                response = JSONResponse({"detail": "This origin is not allowed to use Prism."}, status_code=403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
