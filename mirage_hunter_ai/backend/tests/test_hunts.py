import time

import pytest

from tests.conftest import hunt_body, wait_terminal


@pytest.mark.parametrize("override, field", [
    ({"strategies": ["hybrid", "random"]}, "strategies"),
    ({"strategies": []}, "strategies"),
    ({"strategies": ["magic"]}, "strategies"),
    ({"transforms": ["blur"]}, "transforms"),
    ({"model_id": "nope"}, "model_id"),
    ({"dataset_id": "nope"}, "dataset_id"),
    ({"budget": 31}, "budget"),
    ({"verified": True}, "verified"),
])
def test_create_hunt_validation(client, override, field):
    response = client.post("/api/hunts", json=hunt_body(**override))
    assert response.status_code == 422
    assert field in str(response.json()["detail"])


def test_hunt_lifecycle_done(client):
    response = client.post("/api/hunts", json=hunt_body(strategies=["tpe"], transforms=["jpeg", "noise", "blur",
                                                                                           "brightness"]))
    assert response.status_code == 202
    created = response.json()
    assert created["status"] == "queued" and created["run_id"] == created["job_id"]
    assert created["failures_over_inference"] == [] and created["new_failures"] is None
    run = wait_terminal(client, created["job_id"])
    assert run["status"] == "done"
    assert run["strategies"] == ["tpe_only"]
    assert run["progress"] == 1.0 and run["inference_used"] == 6 and run["inference_budget"] == 6
    assert run["failures_over_inference"] == [1, 1, 1, 2, 2, 2]
    assert [p["step"] for p in run["tpe_narrowing"]] == [1, 2, 3, 4, 5, 6]
    assert abs(sum(p["priority"] for p in run["transform_priority"]) - 1) < 1e-9
    assert len(run["new_failures"]) == 2 and run["new_failures"][0]["asset_url_transformed"]
    assert run["logs"] and run["logs"][-1]["phase"] == "finished"
    assert run["baseline_ready"] is True and run["error_message"] is None
    assert client.get("/api/hunts").json()[0]["job_id"] == created["job_id"]


def test_unknown_hunt_404(client):
    for path in ("", "/cancel", "/baseline", "/results", "/trials", "/export"):
        method = client.post if path == "/cancel" else client.get
        assert method(f"/api/hunts/nope{path}").status_code == 404


def test_public_demo_limits_uploads_and_review(client, monkeypatch):
    monkeypatch.setenv("MIRAGEHUNTER_PUBLIC_DEMO", "1")
    for resource in ("models", "datasets"):
        invalid_file = {"file": ("example.zip", b"not a ZIP", "application/zip")}
        assert client.post(f"/api/{resource}", files=invalid_file).status_code == 403
        assert client.post(f"/api/{resource}", files=invalid_file,
                           headers={"Authorization": "Bearer secret-token"}).status_code == 422
    assert client.post("/api/hunts/other/failures/1/review", json={"decision": "preserved"}).status_code == 403
    assert client.post("/api/hunts", json=hunt_body()).status_code == 202


def test_cancel_running_job(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "slow")
    job_id = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    deadline = time.time() + 30
    while client.get(f"/api/hunts/{job_id}").json()["status"] != "running" and time.time() < deadline:
        time.sleep(0.1)
    assert client.post(f"/api/hunts/{job_id}/cancel").status_code == 202
    run = wait_terminal(client, job_id)
    assert run["status"] == "cancelled"
    assert client.post(f"/api/hunts/{job_id}/cancel").status_code == 409


def test_worker_error_marks_failed_without_paths(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "error")
    job_id = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    run = wait_terminal(client, job_id)
    assert run["status"] == "failed"
    assert "Unknown ground_truth_label" in run["error_message"] and "/tmp" not in run["error_message"]


def test_worker_crash_marks_failed(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "crash")
    job_id = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    run = wait_terminal(client, job_id)
    assert run["status"] == "failed" and "exited with code 3" in run["error_message"]


def test_timeout(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "slow")
    job_id = client.post("/api/hunts", json=hunt_body(timeout_s=1)).json()["job_id"]
    run = wait_terminal(client, job_id)
    assert run["status"] == "timeout" and "1 s" in run["error_message"]


def test_queue_respects_concurrency(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "slow")
    first = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    second = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    time.sleep(1.5)
    assert client.get(f"/api/hunts/{second}").json()["status"] == "queued"
    assert client.get("/health").json()["queue"] == "running"
    client.post(f"/api/hunts/{second}/cancel")
    assert client.get(f"/api/hunts/{second}").json()["status"] == "cancelled"
    client.post(f"/api/hunts/{first}/cancel")
    assert wait_terminal(client, first)["status"] == "cancelled"


def test_baseline_results_trials(client, finished_job):
    baseline = client.get(f"/api/hunts/{finished_job}/baseline")
    assert baseline.status_code == 200 and baseline.json()["accuracy"] == 0.75
    assert "records" not in baseline.json()
    results = client.get(f"/api/hunts/{finished_job}/results").json()
    assert results["statuses"]["candidate"] == 2 and results["statuses"]["not_failed"] == 4
    assert results["statuses"]["baseline_incorrect"] == 1 and results["baseline_incorrect"] == 1
    assert len(results["failures"]) == 2
    trials = client.get(f"/api/hunts/{finished_job}/trials", params={"limit": 4})
    assert trials.headers["x-total-count"] == "6" and len(trials.json()) == 4
    assert [t["query_index"] for t in trials.json()] == [1, 2, 3, 4]
    filtered = client.get(f"/api/hunts/{finished_job}/trials", params={"status": "candidate"}).json()
    assert len(filtered) == 2
    assert client.get(f"/api/hunts/{finished_job}/trials", params={"offset": -1}).status_code == 422
    assert client.get(f"/api/hunts/{finished_job}/trials", params={"status": "bogus"}).status_code == 422
    assert len(client.get(f"/api/hunts/{finished_job}/trials", params={"limit": 1000}).json()) == 6


def test_not_ready_while_running(client, monkeypatch):
    monkeypatch.setenv("FAKE_RUNNER_MODE", "slow")
    job_id = client.post("/api/hunts", json=hunt_body()).json()["job_id"]
    for path in ("/results", "/export"):
        response = client.get(f"/api/hunts/{job_id}{path}")
        assert response.status_code == 202 and response.json() == {"status": "not_ready"}
    client.post(f"/api/hunts/{job_id}/cancel")
    wait_terminal(client, job_id)
