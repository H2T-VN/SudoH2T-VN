"""MirageHunter FastAPI app: `uvicorn api.main:app` from the backend/ folder."""
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from api import config, registry, store
from api.dispatcher import Dispatcher
from api.routes import assets, datasets, export, health, hunts, models

log = logging.getLogger("api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.basicConfig(level=logging.INFO)
    store.init_db()
    registry.seed_demo_model()
    registry.seed_demo_dataset()
    for job_id in store.recover_interrupted_jobs():
        log.warning("Job %s was interrupted by a restart; marked failed", job_id)
    dispatcher = Dispatcher()
    app.state.dispatcher = dispatcher
    dispatcher.start()
    try:
        yield
    finally:
        dispatcher.stop()


app = FastAPI(title="MirageHunter API", version=config.VERSION, lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.frontend_origins(), allow_credentials=False,
                   allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["*"],
                   expose_headers=["X-Total-Count", "Content-Disposition"])


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


app.include_router(health.router)
for router in (models.router, datasets.router, hunts.router, assets.router, export.router):
    app.include_router(router, prefix="/api")

if frontend := os.environ.get("MIRAGEHUNTER_FRONTEND_DIR"):
    frontend_root = Path(frontend)
    app.mount("/assets", StaticFiles(directory=frontend_root / "assets"), name="frontend-assets")

    @app.get("/favicon.svg", include_in_schema=False)
    def favicon():
        return FileResponse(frontend_root / "favicon.svg")
