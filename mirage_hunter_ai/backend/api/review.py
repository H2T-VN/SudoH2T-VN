"""Server-side review. hunt/result.json is never modified; reviews are an append-only overlay bound to
the model hash and both pixel hashes recomputed from server files."""
import json
import uuid
from pathlib import Path

from api import registry, store

FAILURE_STATUSES = ("baseline_incorrect", "candidate", "confirmed_failure", "not_failed", "invalid")


def load_result(job: dict) -> dict | None:
    if not job or not job.get("attempt_dir"):
        return None
    path = Path(job["attempt_dir"]) / "hunt" / "result.json"
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def load_baseline(job: dict) -> dict | None:
    if not job or not job.get("attempt_dir"):
        return None
    path = Path(job["attempt_dir"]) / "baseline.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None


def _preserved_reviews(job_id: str) -> set[tuple[str, str, str, str]]:
    with store.db() as conn:
        rows = conn.execute(
            "SELECT failure_id, model_sha256, source_pixel_hash, transformed_pixel_hash FROM review_records "
            "WHERE job_id = ? AND decision = 'preserved'", (job_id,)).fetchall()
    return {tuple(row) for row in rows}


def _effective(trial: dict, preserved: set) -> str:
    status = trial.get("failure_status", "")
    if status != "candidate":
        return status
    key = (str(trial.get("trial_id")), trial.get("model_sha256"), trial.get("source_sha256"),
           trial.get("image_sha256"))
    return "confirmed_failure" if key in preserved else status


def effective_failure_status(job_id: str, trial: dict) -> str:
    return _effective(trial, _preserved_reviews(job_id))


def with_effective_statuses(job_id: str, trials: list[dict]) -> list[dict]:
    """Copies of the trials with `failure_status` replaced by the effective status (one DB query)."""
    preserved = _preserved_reviews(job_id)
    out = []
    for trial in trials:
        copy = dict(trial)
        copy["original_failure_status"] = trial.get("failure_status")
        copy["failure_status"] = _effective(trial, preserved)
        out.append(copy)
    return out


def find_trial(result: dict, failure_id: str) -> dict | None:
    return next((t for t in result.get("trials", []) if str(t.get("trial_id")) == str(failure_id)), None)


class ReviewConflict(Exception):
    pass


def recompute_hashes(job: dict, trial: dict) -> tuple[str, str, str]:
    import numpy as np
    from PIL import Image

    from app.evaluation.fingerprint import pixel_hash

    model = registry.get_model_row(job["model_id"])
    if model is None:
        raise ReviewConflict("The model for this hunt is no longer registered")
    model_sha = registry.sha256_file(Path(model["artifact_dir"]) / model["model_file"])
    root = Path(job["attempt_dir"]).resolve()
    trial_dir = (root / "hunt" / str(trial.get("artifact_path", ""))).resolve()
    if root not in trial_dir.parents:
        raise ReviewConflict("Evidence files are missing")
    try:
        original = np.asarray(Image.open(trial_dir / "original.png").convert("RGB"))
        transformed = np.asarray(Image.open(trial_dir / "transformed.png").convert("RGB"))
    except OSError as exc:
        raise ReviewConflict("Evidence files are missing") from exc
    return model_sha, pixel_hash(original), pixel_hash(transformed)


def submit_review(job: dict, trial: dict, decision: str, reviewer_name: str | None) -> str:
    """Stores the review and returns the new effective status. Raises ReviewConflict (HTTP 409)."""
    current = effective_failure_status(job["job_id"], trial)
    if current != "candidate":
        raise ReviewConflict(f"Only candidate failures can be reviewed; this trial is {current}")
    model_sha, source_hash, transformed_hash = recompute_hashes(job, trial)
    if (model_sha, source_hash, transformed_hash) != (trial.get("model_sha256"), trial.get("source_sha256"),
                                                      trial.get("image_sha256")):
        raise ReviewConflict("Model or evidence images changed since the hunt; review not stored")
    with store.db() as conn:
        conn.execute(
            "INSERT INTO review_records (review_id, job_id, failure_id, decision, model_sha256, source_pixel_hash,"
            " transformed_pixel_hash, reviewer_name, reviewed_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (uuid.uuid4().hex, job["job_id"], str(trial["trial_id"]), decision, model_sha, source_hash,
             transformed_hash, reviewer_name, store.now()))
    return effective_failure_status(job["job_id"], trial)


def list_reviews(job_id: str) -> list[dict]:
    with store.db() as conn:
        rows = conn.execute("SELECT failure_id, decision, reviewer_name, reviewed_at FROM review_records "
                            "WHERE job_id = ? ORDER BY reviewed_at", (job_id,)).fetchall()
    return [dict(row) for row in rows]
