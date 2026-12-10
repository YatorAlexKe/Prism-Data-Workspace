from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os

from routers import ingest, query, profile, projects, schema, sheets, connections, models
from utils.origins import OriginGuard, allowed_hosts, allowed_origins

app = FastAPI(title="Prism — AI Data Workspace", version="2.0.0")

origins = allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(OriginGuard, origins=origins)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts(origins))

app.include_router(ingest.router,       prefix="/api", tags=["ingest"])
app.include_router(query.router,        prefix="/api", tags=["query"])
app.include_router(profile.router,      prefix="/api", tags=["profile"])
app.include_router(projects.router,     prefix="/api", tags=["projects"])
app.include_router(schema.router,       prefix="/api", tags=["schema"])
app.include_router(sheets.router,       prefix="/api", tags=["sheets"])
app.include_router(connections.router,  prefix="/api", tags=["connections"])
app.include_router(models.router,       prefix="/api", tags=["llm"])

# The Vite build emits to frontend/dist/. In development you typically run
# `npm run dev` (Vite on :5173 with /api proxied here); the dist folder may
# not exist yet — that's fine, FastAPI just won't mount any static files
# and the JSON fallback at "/" serves as a health check.
dist_path = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
assets_path = os.path.join(dist_path, "assets")
if os.path.exists(assets_path):
    app.mount("/assets", StaticFiles(directory=assets_path), name="assets")

# index.html must never be reused from the browser cache without checking:
# it names the hashed JS/CSS bundles, so a stale copy keeps loading the old
# UI after a rebuild until the user refreshes. "no-cache" makes the browser
# revalidate on every load (cheap: an ETag check returns 304 when unchanged).
# The hashed files under /assets change name on every build, so they're safe
# to cache.
INDEX_HEADERS = {"Cache-Control": "no-cache"}


def _index_response():
    index_path = os.path.join(dist_path, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path, headers=INDEX_HEADERS)
    return None


@app.get("/")
async def root():
    return _index_response() or {"message": "Prism API running — run `npm run build` in frontend/ to serve the UI"}

@app.get("/health")
async def health():
    return {"status": "ok", "version": "2.0.0"}

# Catch-all for client-side routes (/dashboard, /query, /ingest, …) so a hard
# refresh on any React Router path still returns the SPA shell. Must be defined
# AFTER the API routers so /api/* still hits the actual endpoints.
@app.get("/{full_path:path}")
async def spa_fallback(full_path: str):
    return _index_response() or {"message": "Prism API running"}
