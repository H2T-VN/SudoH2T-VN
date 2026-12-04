import shutil
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool

from api import config, registry, upload
from api.routes.deps import require_admin, require_demo_operator
from api.schemas import ModelRecord

router = APIRouter(tags=["models"])


async def read_limited(request: Request, file: UploadFile) -> bytes:
    limit = config.max_upload_bytes()
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit + 64 * 1024:
        raise HTTPException(422, f"Upload exceeds the {limit // (1024 * 1024)} MiB limit")
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(422, f"Upload exceeds the {limit // (1024 * 1024)} MiB limit")
    return data


@router.get("/models", response_model=list[ModelRecord])
def list_models():
    return registry.list_models()


@router.post("/models", response_model=ModelRecord, status_code=201, dependencies=[Depends(require_demo_operator)])
async def upload_model(request: Request, file: UploadFile = File(...), name: str | None = Form(default=None),
                       description: str | None = Form(default=None)):
    filename = (file.filename or "").lower()
    suffix = "." + filename.rsplit(".", 1)[-1] if "." in filename else ""
    if suffix in upload.BLOCKED_EXTENSIONS:
        raise HTTPException(422, f"File type {suffix} is not accepted; upload a ZIP with model.onnx + manifest")
    if suffix != ".zip":
        raise HTTPException(422, "Upload a .zip bundle containing model.onnx and model_manifest.json")
    data = await read_limited(request, file)
    try:
        archive = upload.check_zip(data, max_files=20, max_unpacked=config.max_upload_bytes(),
                                   allowed_ext=upload.MODEL_ALLOWED_EXTENSIONS)
    except upload.UploadRejected as exc:
        raise HTTPException(422, str(exc)) from exc
    model_id = f"user-{uuid.uuid4().hex[:12]}"
    target = config.uploads_dir() / "models" / model_id
    bundle = upload.extract(archive, target)
    try:
        meta = registry.read_bundle_metadata(bundle)
    except (ValueError, KeyError, OSError) as exc:
        shutil.rmtree(target, ignore_errors=True)
        raise HTTPException(422, f"Invalid bundle: {exc}") from exc
    ok, reason, _ = await run_in_threadpool(upload.run_smoke_inference, bundle, config.smoke_timeout_s())
    registry.register_model(
        model_id, name=(name or meta["model_id"])[:100], architecture=meta["architecture"],
        class_names=meta["class_names"], size_mb=meta["size_mb"], status="validated" if ok else "rejected",
        source="user", description=(description or "Uploaded ONNX bundle")[:500],
        validation=None if ok else reason, artifact_dir=str(bundle.resolve()), model_file=meta["model_file"],
        model_sha256=meta["model_sha256"])
    return registry.get_model(model_id)


@router.patch("/models/{model_id}/disable", response_model=ModelRecord, dependencies=[Depends(require_admin)])
def disable_model(model_id: str):
    if not registry.disable_model(model_id):
        raise HTTPException(404, "Model not found")
    return registry.get_model(model_id)


@router.delete("/models/{model_id}", dependencies=[Depends(require_admin)])
def delete_model(model_id: str):
    if not registry.delete_model(model_id):
        raise HTTPException(404, "Model not found")
    return {"deleted": model_id}
