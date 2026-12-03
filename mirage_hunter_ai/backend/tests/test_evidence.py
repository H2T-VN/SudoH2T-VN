import io
import zipfile

from api import assets, store


def test_assets_served_and_scoped(client, finished_job):
    run = client.get(f"/api/hunts/{finished_job}").json()
    url = run["new_failures"][0]["asset_url_original"]
    response = client.get(url)
    assert response.status_code == 200 and response.content[:4] == b"\x89PNG"
    assert client.get(f"/api/hunts/{finished_job}/assets/unknown").status_code == 404
    # A mapping that escapes the attempt directory is refused.
    with store.db() as conn:
        conn.execute("INSERT INTO asset_map VALUES (?,?,?)", ("evil", finished_job, "../../../etc/hostname"))
    assert client.get(f"/api/hunts/{finished_job}/assets/evil").status_code == 403


def test_asset_registration_idempotent(client, finished_job):
    job = store.get_job(finished_job)
    first = assets.register_assets_from_attempt(finished_job, job["attempt_dir"])
    second = assets.register_assets_from_attempt(finished_job, job["attempt_dir"])
    assert first == second
    with store.db() as conn:
        count = conn.execute("SELECT COUNT(*) FROM asset_map WHERE job_id = ?", (finished_job,)).fetchone()[0]
    assert count == len(first) == 12


def test_review_flow(client, finished_job):
    base = f"/api/hunts/{finished_job}/failures"
    assert client.post(f"{base}/1/review", json={"decision": "preserved"}).status_code == 409  # not_failed
    assert client.post(f"{base}/999/review", json={"decision": "preserved"}).status_code == 404
    assert client.post(f"{base}/0/review", json={"decision": "preserved", "verified": True}).status_code == 422
    undecided = client.post(f"{base}/0/review", json={"decision": "uncertain"})
    assert undecided.status_code == 200 and undecided.json()["failure_status"] == "candidate"
    again = client.post(f"{base}/0/review", json={"decision": "not_preserved"})
    assert again.status_code == 200 and again.json()["failure_status"] == "candidate"
    confirmed = client.post(f"{base}/0/review", json={"decision": "preserved", "reviewer_name": "H2T"})
    assert confirmed.json()["failure_status"] == "confirmed_failure"
    assert client.post(f"{base}/0/review", json={"decision": "preserved"}).status_code == 409
    results = client.get(f"/api/hunts/{finished_job}/results").json()
    assert results["statuses"]["confirmed_failure"] == 1 and results["statuses"]["candidate"] == 1
    with store.db() as conn:
        assert conn.execute("SELECT COUNT(*) FROM review_records").fetchone()[0] == 3


def test_review_rejects_tampered_evidence(client, finished_job):
    from pathlib import Path

    from PIL import Image
    job = store.get_job(finished_job)
    Image.new("RGB", (8, 8)).save(Path(job["attempt_dir"]) / "hunt" / "trial-000003" / "transformed.png")
    response = client.post(f"/api/hunts/{finished_job}/failures/3/review", json={"decision": "preserved"})
    assert response.status_code == 409 and "changed" in response.json()["detail"]


def test_export_zip(client, finished_job):
    client.post(f"/api/hunts/{finished_job}/failures/0/review", json={"decision": "preserved"})
    response = client.get(f"/api/hunts/{finished_job}/export")
    assert response.status_code == 200 and "attachment" in response.headers["content-disposition"]
    archive = zipfile.ZipFile(io.BytesIO(response.content))
    names = archive.namelist()
    for required in ("report.json", "trials.csv", "test_regression.py", "reviews.json"):
        assert required in names
    assert "cases/confirmed/trial-000000/transformed.png" in names
    assert "cases/candidate/trial-000003/original.png" in names
    assert all(".." not in n and not n.startswith("/") for n in names)
    job = store.get_job(finished_job)
    for name in names:
        assert job["attempt_dir"].encode() not in archive.read(name), name
    test_file = archive.read("test_regression.py").decode()
    assert store.get_job(finished_job) and "EXPECTED_MODEL_SHA256" in test_file
    compile(test_file, "test_regression.py", "exec")
