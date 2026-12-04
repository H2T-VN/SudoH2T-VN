import hashlib
import json
import time

import pytest
from fastapi.testclient import TestClient

TERMINAL = {"done", "failed", "cancelled", "timeout"}


def _sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_legacy_bundle(root, classes=("n01440764", "n02102040", "n02979186")):
    """Minimal legacy-format bundle: enough for registry seeding (hashes), not for real inference."""
    root.mkdir(parents=True)
    (root / "mobilenetv3_imagenette.onnx").write_bytes(b"fake-onnx")
    (root / "class_to_idx.json").write_text(json.dumps({c: i for i, c in enumerate(classes)}))
    (root / "preprocessing.json").write_text("{}")
    (root / "onnx_parity_report.json").write_text(json.dumps({"status": "passed", "samples": 32}))
    names = ("mobilenetv3_imagenette.onnx", "class_to_idx.json", "preprocessing.json", "onnx_parity_report.json")
    manifest = {"model_id": "fake-model", "architecture": "mobilenet_v3_small", "output_kind": "logits",
                "parity_status": "passed", "sha256": {n: _sha(root / n) for n in names}}
    (root / "model_manifest.json").write_text(json.dumps(manifest))
    return root


def make_dataset(root, labels=("n01440764", "n02102040")):
    from PIL import Image
    (root / "images").mkdir(parents=True)
    lines = ["image_filename,ground_truth_label"]
    for i, label in enumerate(labels):
        Image.new("RGB", (4, 4), (i * 40, 10, 10)).save(root / "images" / f"{i}.png")
        lines.append(f"images/{i}.png,{label}")
    (root / "labels.csv").write_text("\n".join(lines) + "\n")
    return root


@pytest.fixture
def env(tmp_path, monkeypatch):
    bundle = make_legacy_bundle(tmp_path / "bundle")
    dataset = make_dataset(tmp_path / "dataset")
    monkeypatch.setenv("MIRAGEHUNTER_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.delenv("MIRAGEHUNTER_DB_PATH", raising=False)
    monkeypatch.setenv("MIRAGEHUNTER_ARTIFACT_DIR", str(bundle))
    monkeypatch.setenv("MIRAGEHUNTER_DATASET_DIR", str(dataset))
    monkeypatch.setenv("MIRAGEHUNTER_RUNNER", "tests.fake_runner:run")
    monkeypatch.setenv("FAKE_MODEL_SHA", _sha(bundle / "mobilenetv3_imagenette.onnx"))
    monkeypatch.setenv("ADMIN_TOKEN", "secret-token")
    monkeypatch.delenv("FAKE_RUNNER_MODE", raising=False)
    return tmp_path


@pytest.fixture
def client(env):
    from api.main import app
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def db(env):
    from api import store
    store.init_db()
    return store


def hunt_body(**overrides):
    body = {"model_id": "fake-model", "dataset_id": "imagenette-reviewed-subset", "strategies": ["hybrid"],
            "transforms": [], "budget": 6, "seed": 42, "timeout_s": 60}
    body.update(overrides)
    return body


def wait_terminal(client, job_id, timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        run = client.get(f"/api/hunts/{job_id}").json()
        if run["status"] in TERMINAL:
            return run
        time.sleep(0.2)
    raise AssertionError(f"Job {job_id} did not finish: {run}")


@pytest.fixture
def finished_job(client):
    job_id = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    run = wait_terminal(client, job_id)
    assert run["status"] == "done", run
    return job_id
