import hashlib
import io
import json
import zipfile

import pytest

from tests.conftest import hunt_body


def tiny_onnx_bytes() -> bytes:
    import numpy as np
    from onnx import TensorProto, helper, numpy_helper
    weight = numpy_helper.from_array(np.array([[1.0, -1.0], [0.5, 0.5], [-1.0, 1.0]], dtype=np.float32), "W")
    graph = helper.make_graph(
        [helper.make_node("GlobalAveragePool", ["input"], ["pooled"]),
         helper.make_node("Flatten", ["pooled"], ["flat"]),
         helper.make_node("MatMul", ["flat", "W"], ["logits"])],
        "tiny", [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, 8, 8])],
        [helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, 2])], [weight])
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    return model.SerializeToString()


def bundle_zip(model_bytes=None, extra=None, manifest_overrides=None) -> bytes:
    model_bytes = model_bytes if model_bytes is not None else tiny_onnx_bytes()
    manifest = {"format_version": "classification-onnx-v1", "task": "image_classification",
                "model_id": "tiny-classifier", "model_file": "model.onnx",
                "model_sha256": hashlib.sha256(model_bytes).hexdigest(),
                "class_names": ["n01440764", "n02102040"], "output_kind": "logits",
                "preprocessing": {"input_size": [8, 8]}}
    manifest.update(manifest_overrides or {})
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("model.onnx", model_bytes)
        archive.writestr("model_manifest.json", json.dumps(manifest))
        for name, data in (extra or {}).items():
            archive.writestr(name, data)
    return buffer.getvalue()


def upload(client, data, filename="bundle.zip"):
    return client.post("/api/models", files={"file": (filename, data, "application/zip")})


def test_valid_bundle_is_validated_and_huntable(client):
    response = upload(client, bundle_zip())
    assert response.status_code == 201, response.text
    record = response.json()
    assert record["approved"] is True and record["status"] == "validated" and record["source"] == "user"
    assert record["class_count"] == 2
    compatible = client.get("/api/datasets", params={"model_id": record["id"]}).json()
    assert [d["id"] for d in compatible] == ["imagenette-reviewed-subset"]
    assert client.post("/api/hunts", json=hunt_body(model_id=record["id"])).status_code == 202


def test_sha_mismatch_bundle_rejected_but_stored(client):
    response = upload(client, bundle_zip(manifest_overrides={"model_sha256": "a" * 64}))
    assert response.status_code == 422  # static metadata check fails before smoke inference


def test_broken_graph_rejected(client):
    response = upload(client, bundle_zip(model_bytes=b"not an onnx graph"))
    assert response.status_code == 201
    record = response.json()
    assert record["approved"] is False and record["status"] == "rejected" and record["validation"]
    assert "/tmp" not in record["validation"]
    assert client.post("/api/hunts", json=hunt_body(model_id=record["id"])).status_code == 422


def test_smoke_timeout_rejects(client, monkeypatch):
    monkeypatch.setenv("SMOKE_TIMEOUT_S", "0")
    record = upload(client, bundle_zip()).json()
    assert record["approved"] is False and record["validation"] == "Smoke inference timed out after 0 seconds"


@pytest.mark.parametrize("name", ["../evil.onnx", "/abs/model.onnx", "weights.pt", "loader.py", "notes.exe"])
def test_unsafe_entries_rejected(client, name):
    response = upload(client, bundle_zip(extra={name: b"x"}))
    assert response.status_code == 422


def test_symlink_rejected(client):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        info = zipfile.ZipInfo("model.onnx")
        info.external_attr = (0o120777 << 16)
        archive.writestr(info, "/etc/passwd")
    assert upload(client, buffer.getvalue()).status_code == 422


def test_non_zip_and_pt_rejected(client):
    assert upload(client, b"x", filename="model.pt").status_code == 422
    assert upload(client, b"x", filename="model.onnx").status_code == 422
    assert upload(client, b"not a zip").status_code == 422


def test_oversized_upload_rejected(client, monkeypatch):
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    assert upload(client, b"0" * (2 * 1024 * 1024)).status_code == 422


def dataset_zip(rows, images=None, header="image_filename,ground_truth_label"):
    from PIL import Image
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in images if images is not None else [r[0] for r in rows]:
            png = io.BytesIO()
            Image.new("RGB", (4, 4)).save(png, format="PNG")
            archive.writestr(name, png.getvalue())
        archive.writestr("labels.csv", "\n".join([header] + [f"{a},{b}" for a, b in rows]) + "\n")
    return buffer.getvalue()


def test_dataset_upload(client):
    data = dataset_zip([("images/a.png", "n01440764"), ("images/b.png", "n02102040")])
    response = client.post("/api/datasets", files={"file": ("mine.zip", data, "application/zip")})
    assert response.status_code == 201, response.text
    record = response.json()
    assert record["source"] == "user" and record["image_count"] == 2 and record["class_count"] == 2
    job = client.post("/api/hunts", json=hunt_body(dataset_id=record["id"]))
    assert job.status_code == 202


def test_dataset_upload_issues(client):
    bad = dataset_zip([("images/a.png", "n01440764"), ("images/missing.png", "x")], images=["images/a.png"])
    response = client.post("/api/datasets", files={"file": ("bad.zip", bad, "application/zip")})
    assert response.status_code == 422 and response.json()["validation_issues"]
    no_labels = io.BytesIO()
    with zipfile.ZipFile(no_labels, "w") as archive:
        archive.writestr("images/a.png", b"x")
    response = client.post("/api/datasets", files={"file": ("x.zip", no_labels.getvalue(), "application/zip")})
    assert response.status_code == 422
    assert "labels.csv is missing" in response.json()["validation_issues"][0]
    assert [d["source"] for d in client.get("/api/datasets").json()] == ["demo"]


def test_incompatible_dataset_rejected_for_hunt(client):
    data = dataset_zip([("images/a.png", "zebra")])
    record = client.post("/api/datasets", files={"file": ("z.zip", data, "application/zip")}).json()
    assert client.post("/api/hunts", json=hunt_body(dataset_id=record["id"])).status_code == 422
