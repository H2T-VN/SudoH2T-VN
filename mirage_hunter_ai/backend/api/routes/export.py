import csv
import io
import json
import zipfile
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, Response

from api import assets, registry, review, serialization, store

router = APIRouter(tags=["export"])
CSV_FIELDS = [f for f in serialization.TRIAL_FIELDS if f not in ("physical_parameters",)] + [
    "ground_truth_label", "transformed_pred_label"]

REGRESSION_TEMPLATE = '''"""MirageHunter regression tests for hunt {job_id}.

Model SHA256: {model_sha256}
Replays every exported failure case (confirmed and candidate) against the same model artifact.

    pip install -e path/to/ai-service
    export MIRAGEHUNTER_ARTIFACT_DIR=/path/to/model/bundle   # must hash to the SHA256 above
    pytest test_regression.py
"""
import os
from pathlib import Path

import pytest

EXPECTED_MODEL_SHA256 = "{model_sha256}"
HERE = Path(__file__).parent
CASES = sorted(p.parent for p in HERE.glob("cases/*/*/fingerprint.json"))


@pytest.fixture(scope="module")
def model():
    artifact_dir = os.environ.get("MIRAGEHUNTER_ARTIFACT_DIR")
    if not artifact_dir:
        pytest.skip("Set MIRAGEHUNTER_ARTIFACT_DIR to the model bundle")
    from app.models.configurable_classifier import load_classifier
    loaded = load_classifier(artifact_dir, trusted_local=os.environ.get("MIRAGEHUNTER_TRUSTED_LOCAL_MODEL") == "1")
    assert loaded.model_sha256 == EXPECTED_MODEL_SHA256, "Model artifact changed since this export"
    return loaded


@pytest.mark.parametrize("case", CASES, ids=[f"{{p.parent.name}}/{{p.name}}" for p in CASES])
def test_failure_reproduces(model, case):
    from app.evaluation.fingerprint import replay_case
    replay_case(case, model)


def test_export_has_cases():
    if not CASES:
        pytest.skip("This hunt produced no candidate or confirmed failures")
'''


def _sanitized_fingerprint(path: Path, case_dir: str) -> str:
    record = json.loads(path.read_text(encoding="utf-8"))
    record["replay_command"] = (f'python -m app.pipelines.replay --case "{case_dir}" '
                                '--artifacts "$MIRAGEHUNTER_ARTIFACT_DIR"')
    record.pop("environment", None)
    return json.dumps(record, indent=2)


@router.get("/hunts/{job_id}/export")
def export_hunt(job_id: str):
    job = store.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Hunt not found")
    if job["status"] not in store.TERMINAL:
        return JSONResponse(status_code=202, content={"status": "not_ready"})
    result = review.load_result(job)
    if result is None:
        raise HTTPException(409, f"Hunt ended with status '{job['status']}' and produced no results to export")
    root = Path(job["attempt_dir"]).resolve()
    trials = sorted(review.with_effective_statuses(job_id, result.get("trials", [])), key=lambda t: t["query_index"])
    model = registry.get_model_row(job["model_id"])
    model_sha = result.get("trials", [{}])[0].get("model_sha256") if result.get("trials") else (
        model["model_sha256"] if model else "")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in ("report.json", "baseline.json"):
            if (root / name).is_file():
                archive.write(root / name, name)
        rows = io.StringIO()
        writer = csv.DictWriter(rows, fieldnames=CSV_FIELDS, extrasaction="ignore")
        writer.writeheader()
        for trial in trials:
            view = serialization.trial_view(job_id, trial)
            writer.writerow(view)
        archive.writestr("trials.csv", rows.getvalue())
        archive.writestr("reviews.json", json.dumps(review.list_reviews(job_id), indent=2))
        for trial in trials:
            if trial["failure_status"] not in ("confirmed_failure", "candidate"):
                continue
            kind = "confirmed" if trial["failure_status"] == "confirmed_failure" else "candidate"
            rel = assets.trial_relative_path(trial, "fingerprint.json")
            if rel is None:
                continue
            case_src = (root / rel).parent.resolve()
            if root not in case_src.parents:
                continue
            case_dir = f"cases/{kind}/trial-{int(trial['trial_id']):06d}"
            for filename in ("original.png", "transformed.png"):
                if (case_src / filename).is_file():
                    archive.write(case_src / filename, f"{case_dir}/{filename}")
            if (case_src / "fingerprint.json").is_file():
                archive.writestr(f"{case_dir}/fingerprint.json",
                                 _sanitized_fingerprint(case_src / "fingerprint.json", case_dir))
        archive.writestr("test_regression.py", REGRESSION_TEMPLATE.format(job_id=job_id, model_sha256=model_sha))
    headers = {"Content-Disposition": f'attachment; filename="miragehunter-{job_id[:12]}.zip"'}
    return Response(content=buffer.getvalue(), media_type="application/zip", headers=headers)
