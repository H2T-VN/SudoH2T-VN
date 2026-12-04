import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from api import config, registry, review, serialization, store
from api.routes.deps import require_demo_operator
from api.schemas import HuntCreateRequest, HuntResults, HuntRun, ReviewRequest

router = APIRouter(tags=["hunts"])
NOT_READY = {"status": "not_ready"}


def _job_or_404(job_id: str) -> dict:
    job = store.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Hunt not found")
    return job


def _invalid(field: str, message: str) -> HTTPException:
    return HTTPException(422, [{"loc": ["body", field], "msg": message, "type": "value_error"}])


@router.post("/hunts", response_model=HuntRun, status_code=202)
def create_hunt(body: HuntCreateRequest, request: Request):
    if len(body.strategies) != 1 or body.strategies[0] not in config.STRATEGY_ALIASES:
        raise _invalid("strategies", "Choose exactly one strategy: random, tpe, linucb or hybrid")
    if body.transforms and sorted(body.transforms) != sorted(config.ALL_TRANSFORMS):
        raise _invalid("transforms", "The hunt always searches all four transforms (brightness, blur, noise, "
                                     "jpeg); send [] or the full set")
    model = registry.get_model_row(body.model_id)
    if model is None:
        raise _invalid("model_id", "Unknown model")
    if not model["approved"]:
        raise _invalid("model_id", f"Model is not approved for hunts ({model['status']})")
    dataset = registry.get_dataset_row(body.dataset_id)
    if dataset is None:
        raise _invalid("dataset_id", "Unknown dataset")
    if config.public_demo() and (model["source"] != "demo" or dataset["source"] != "demo"):
        raise HTTPException(403, "The public demo uses the reviewed demo model and dataset")
    if not registry.is_compatible(body.model_id, body.dataset_id):
        raise _invalid("dataset_id", "Dataset labels are not a subset of the model's class names")
    job_id = uuid.uuid4().hex
    store.create_job(job_id, body.model_id, body.dataset_id, config.STRATEGY_ALIASES[body.strategies[0]],
                     body.budget, body.seed, list(config.ALL_TRANSFORMS), body.timeout_s)
    dispatcher = getattr(request.app.state, "dispatcher", None)
    if dispatcher:
        dispatcher.wake()
    return serialization.hunt_run(store.get_job(job_id))


@router.get("/hunts", response_model=list[HuntRun])
def list_hunts():
    return [serialization.hunt_run(job) for job in store.list_jobs()]


@router.get("/hunts/{job_id}", response_model=HuntRun)
def get_hunt(job_id: str):
    return serialization.hunt_run(_job_or_404(job_id))


@router.post("/hunts/{job_id}/cancel", response_model=HuntRun, status_code=202)
def cancel_hunt(job_id: str):
    job = _job_or_404(job_id)
    if job["status"] in store.TERMINAL:
        raise HTTPException(409, f"Hunt already finished with status '{job['status']}'")
    store.set_cancel_requested(job_id)
    if job["status"] == "queued":
        store.transition_job(job_id, "cancelled")  # never started: nothing to stop
    return serialization.hunt_run(store.get_job(job_id))


@router.get("/hunts/{job_id}/baseline")
def get_baseline(job_id: str):
    job = _job_or_404(job_id)
    baseline = review.load_baseline(job) if job["baseline_ready"] or job["status"] in store.TERMINAL else None
    if baseline is None:
        return JSONResponse(status_code=202, content=NOT_READY)
    for item in baseline.get("per_class", []):
        item["display_name"] = registry.display_name(item.get("class_name"))
    baseline.pop("records", None)
    baseline.pop("eligible_source_ids", None)
    return baseline


@router.get("/hunts/{job_id}/results", response_model=HuntResults)
def get_results(job_id: str):
    job = _job_or_404(job_id)
    if job["status"] not in store.TERMINAL:
        return JSONResponse(status_code=202, content=NOT_READY)
    return serialization.hunt_results(job)


@router.get("/hunts/{job_id}/trials")
def get_trials(job_id: str, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1),
               status: str | None = Query(None)):
    job = _job_or_404(job_id)
    if status is not None and status not in review.FAILURE_STATUSES:
        raise HTTPException(422, f"Unknown status filter; use one of {', '.join(review.FAILURE_STATUSES)}")
    limit = min(limit, 100)
    result = review.load_result(job)
    if result is None:
        return JSONResponse(status_code=202, content=NOT_READY) if job["status"] in store.ACTIVE else []
    trials = sorted(review.with_effective_statuses(job_id, result.get("trials", [])),
                    key=lambda t: t["query_index"])
    if status is not None:
        trials = [t for t in trials if t["failure_status"] == status]
    page = [serialization.trial_view(job_id, t) for t in trials[offset:offset + limit]]
    return JSONResponse(content=page, headers={"X-Total-Count": str(len(trials))})


@router.post("/hunts/{job_id}/failures/{failure_id}/review", dependencies=[Depends(require_demo_operator)])
def review_failure(job_id: str, failure_id: str, body: ReviewRequest):
    job = _job_or_404(job_id)
    result = review.load_result(job)
    trial = review.find_trial(result, failure_id) if result else None
    if trial is None:
        raise HTTPException(404, "Failure not found")
    try:
        effective = review.submit_review(job, trial, body.decision, body.reviewer_name)
    except review.ReviewConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"failure_id": failure_id, "decision": body.decision, "failure_status": effective}
