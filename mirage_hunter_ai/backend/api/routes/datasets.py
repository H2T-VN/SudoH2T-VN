import shutil
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse

from api import config, registry, upload
from api.routes.deps import require_demo_operator
from api.routes.models import read_limited
from api.schemas import DatasetRecord

router = APIRouter(tags=["datasets"])


@router.get("/datasets", response_model=list[DatasetRecord])
def list_datasets(model_id: str | None = None):
    if model_id is not None and registry.get_model_row(model_id) is None:
        raise HTTPException(404, "Model not found")
    return registry.list_datasets(model_id)


@router.get("/datasets/{dataset_id}/images/{index}")
def dataset_image(dataset_id: str, index: int):
    path = registry.dataset_image_path(dataset_id, index)
    if path is None:
        raise HTTPException(404, "Image not found")
    return FileResponse(path, media_type="image/png" if path.suffix.lower() == ".png" else "image/jpeg")


@router.post("/datasets", response_model=DatasetRecord, status_code=201, dependencies=[Depends(require_demo_operator)])
async def upload_dataset(request: Request, file: UploadFile = File(...), name: str | None = Form(default=None)):
    if not (file.filename or "").lower().endswith(".zip"):
        raise HTTPException(422, "Upload a .zip with images/ and labels.csv")
    data = await read_limited(request, file)
    try:
        archive = upload.check_zip(data, max_files=120, max_unpacked=config.max_upload_bytes(),
                                   allowed_ext=upload.DATASET_IMAGE_EXTENSIONS | {".csv"})
    except upload.UploadRejected as exc:
        return JSONResponse(status_code=422, content={"detail": str(exc), "validation_issues": exc.issues})
    dataset_id = f"user-ds-{uuid.uuid4().hex[:12]}"
    target = config.uploads_dir() / "datasets" / dataset_id
    root = upload.extract(archive, target)
    issues = upload.validate_dataset_dir(root)
    if issues:
        shutil.rmtree(target, ignore_errors=True)
        return JSONResponse(status_code=422, content={"detail": "Dataset validation failed",
                                                      "validation_issues": issues})
    return registry.register_dataset(dataset_id, name=(name or file.filename or dataset_id)[:100],
                                     dataset_dir=str(root), source="user")
