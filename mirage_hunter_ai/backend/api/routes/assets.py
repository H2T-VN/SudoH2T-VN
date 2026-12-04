from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from api import assets, store

router = APIRouter(tags=["assets"])


@router.get("/hunts/{job_id}/assets/{asset_id}")
def get_asset(job_id: str, asset_id: str):
    if store.get_job(job_id) is None:
        raise HTTPException(404, "Hunt not found")
    try:
        path = assets.resolve(job_id, asset_id)
    except assets.OutsideAttemptDir as exc:
        raise HTTPException(403, "Forbidden") from exc
    if path is None:
        raise HTTPException(404, "Asset not found")
    return FileResponse(path, media_type="image/png")
