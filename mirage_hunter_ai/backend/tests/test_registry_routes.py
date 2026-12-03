from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from tests.conftest import hunt_body

AUTH = {"Authorization": "Bearer secret-token"}


def test_health(client):
    body = client.get("/health").json()
    for key in ("status", "service", "onnx_runtime", "queue", "ram", "cpu", "version"):
        assert key in body
    assert body["queue"] == "idle"


def test_demo_model_and_dataset_seeded(client):
    models = client.get("/api/models").json()
    assert [(m["id"], m["source"], m["approved"]) for m in models] == [("fake-model", "demo", True)]
    datasets = client.get("/api/datasets").json()
    assert datasets[0]["id"] == "imagenette-reviewed-subset"
    assert datasets[0]["image_count"] == 2
    assert {d["label"] for d in datasets[0]["distribution"]} == {"n01440764", "n02102040"}
    preview = client.get(datasets[0]["preview_images"][0])
    assert preview.status_code == 200 and preview.headers["content-type"] == "image/png"


def test_empty_registry_without_env(env, monkeypatch):
    monkeypatch.delenv("MIRAGEHUNTER_ARTIFACT_DIR")
    from fastapi.testclient import TestClient

    from api.main import app
    with TestClient(app) as c:
        assert c.get("/api/models").json() == []


def test_dataset_filter_by_model(client):
    assert len(client.get("/api/datasets", params={"model_id": "fake-model"}).json()) == 1
    assert client.get("/api/datasets", params={"model_id": "nope"}).status_code == 404


def test_admin_routes_require_token(client):
    assert client.patch("/api/models/fake-model/disable").status_code == 403
    assert client.patch("/api/models/fake-model/disable", headers={"Authorization": "Bearer wrong"}).status_code == 403
    response = client.patch("/api/models/fake-model/disable", headers=AUTH)
    assert response.status_code == 200 and response.json()["approved"] is False
    assert client.post("/api/hunts", json=hunt_body()).status_code == 422
    assert client.delete("/api/models/fake-model").status_code == 403
    assert client.delete("/api/models/fake-model", headers=AUTH).status_code == 200
    assert client.get("/api/models").json() == []


# Feature: hunt-api, Property 4: Registry-only ID resolution — no path injection
@settings(max_examples=100, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(client_id=st.text(min_size=1, max_size=200))
def test_registry_lookup_no_path_injection(client, client_id):
    from api import registry
    model = registry.get_model_row(client_id)
    if model is not None:
        assert model["artifact_dir"] in registry.allowlisted_model_dirs()
    dataset = registry.get_dataset_row(client_id)
    assert dataset is None or dataset["dataset_id"] == client_id
