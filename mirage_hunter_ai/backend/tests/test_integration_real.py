"""End-to-end test with the REAL demo ONNX bundle and dataset (task 11).

Skipped unless MIRAGEHUNTER_REAL_ARTIFACT_DIR and MIRAGEHUNTER_REAL_DATASET_DIR point at the demo data,
e.g. /mnt/d/Competition/demo-data/model and /mnt/d/Competition/demo-data/dataset."""
import io
import os
import zipfile

import pytest
from fastapi.testclient import TestClient

from tests.conftest import wait_terminal

REAL_MODEL = os.environ.get("MIRAGEHUNTER_REAL_ARTIFACT_DIR")
REAL_DATASET = os.environ.get("MIRAGEHUNTER_REAL_DATASET_DIR")
pytestmark = pytest.mark.skipif(not (REAL_MODEL and REAL_DATASET),
                                reason="Set MIRAGEHUNTER_REAL_ARTIFACT_DIR and MIRAGEHUNTER_REAL_DATASET_DIR")


@pytest.fixture
def real_client(tmp_path, monkeypatch):
    monkeypatch.setenv("MIRAGEHUNTER_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("MIRAGEHUNTER_DB_PATH", raising=False)
    monkeypatch.setenv("MIRAGEHUNTER_ARTIFACT_DIR", REAL_MODEL)
    monkeypatch.setenv("MIRAGEHUNTER_DATASET_DIR", REAL_DATASET)
    monkeypatch.delenv("MIRAGEHUNTER_RUNNER", raising=False)
    from api.main import app
    with TestClient(app) as client:
        yield client


def _hunt(client, model_id, budget=3):
    body = {"model_id": model_id, "dataset_id": "imagenette-reviewed-subset", "strategies": ["hybrid"],
            "transforms": [], "budget": budget, "seed": 42, "timeout_s": 300}
    response = client.post("/api/hunts", json=body)
    assert response.status_code == 202, response.text
    return wait_terminal(client, response.json()["job_id"], timeout=300)


def test_real_hunt_end_to_end(real_client):
    models = real_client.get("/api/models").json()
    assert models and models[0]["source"] == "demo" and models[0]["approved"]
    model_id = models[0]["id"]
    run = _hunt(real_client, model_id)
    assert run["status"] == "done", run
    assert run["inference_used"] == 3 and len(run["tpe_narrowing"]) == 3
    baseline = real_client.get(f"/api/hunts/{run['job_id']}/baseline").json()
    assert 0.0 <= baseline["accuracy"] <= 1.0 and baseline["count"] > 0
    results = real_client.get(f"/api/hunts/{run['job_id']}/results").json()
    assert sum(v for k, v in results["statuses"].items() if k != "baseline_incorrect") == 3
    trial = real_client.get(f"/api/hunts/{run['job_id']}/trials").json()[0]
    image = real_client.get(trial["asset_url_transformed"])
    assert image.status_code == 200 and image.content[:4] == b"\x89PNG"
    export = real_client.get(f"/api/hunts/{run['job_id']}/export")
    assert "test_regression.py" in zipfile.ZipFile(io.BytesIO(export.content)).namelist()

    # Property 3: same inputs and seed -> identical trial list (content and order).
    again = _hunt(real_client, model_id)
    keys = ("query_index", "source_image_id", "action", "severity", "transformed_pred", "failure_status",
            "image_sha256")

    def trial_list(job_id):
        return [{k: t[k] for k in keys} for t in real_client.get(f"/api/hunts/{job_id}/trials").json()]

    assert trial_list(run["job_id"]) == trial_list(again["job_id"])
