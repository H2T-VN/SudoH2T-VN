"""Model and dataset registries. Clients only ever send ids; every filesystem path comes from here."""
import csv
import hashlib
import json
import logging
from collections import Counter
from pathlib import Path

from api import config, store

log = logging.getLogger(__name__)

LEGACY_MODEL_FILE = "mobilenetv3_imagenette.onnx"
LEGACY_HASHED_FILES = (LEGACY_MODEL_FILE, "class_to_idx.json", "preprocessing.json", "onnx_parity_report.json")
IMAGENETTE_NAMES = {
    "n01440764": "tench", "n02102040": "English springer", "n02979186": "cassette player",
    "n03000684": "chain saw", "n03028079": "church", "n03394916": "French horn",
    "n03417042": "garbage truck", "n03425413": "gas pump", "n03445777": "golf ball", "n03888257": "parachute",
}
PREVIEW_COUNT = 6


def display_name(label: str | None) -> str | None:
    return IMAGENETTE_NAMES.get(label, label) if label is not None else None


def sha256_file(path) -> str:
    with open(path, "rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


# ----------------------------------------------------------------------------- models

def _model_record(row) -> dict:
    return {
        "id": row["model_id"], "name": row["name"], "architecture": row["architecture"], "task": row["task"],
        "class_count": row["class_count"], "size_mb": row["size_mb"], "approved": bool(row["approved"]),
        "source": row["source"], "description": row["description"], "validation": row["validation"],
        "status": row["status"],
    }


def read_bundle_metadata(bundle_dir) -> dict:
    """Static metadata from a bundle directory (no ONNX Runtime). Raises ValueError on a bad bundle."""
    root = Path(bundle_dir)
    manifest_path = root / "model_manifest.json"
    if not manifest_path.is_file() or manifest_path.stat().st_size > 1024 * 1024:
        raise ValueError("Bundle needs a model_manifest.json up to 1 MiB")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict):
        raise ValueError("model_manifest.json must be a JSON object")
    if "format_version" in manifest:  # classification-onnx-v1 (ConfigurableOnnxClassifier)
        model_file = manifest.get("model_file", "model.onnx")
        class_names = manifest.get("class_names")
        expected_sha = manifest.get("model_sha256")
    else:  # legacy Imagenette bundle (OnnxClassifier)
        model_file = LEGACY_MODEL_FILE
        mapping = json.loads((root / "class_to_idx.json").read_text(encoding="utf-8"))
        class_names = sorted(mapping, key=mapping.get)
        expected_sha = (manifest.get("sha256") or {}).get(LEGACY_MODEL_FILE)
        for name in LEGACY_HASHED_FILES:
            if sha256_file(root / name) != manifest["sha256"][name]:
                raise ValueError(f"SHA256 mismatch: {name}")
    if not isinstance(class_names, list) or len(class_names) < 2:
        raise ValueError("Bundle must declare at least two class names")
    model_path = root / model_file
    if not model_path.is_file():
        raise ValueError("Bundle model file is missing")
    sha = sha256_file(model_path)
    if expected_sha and sha != expected_sha:
        raise ValueError("SHA256 mismatch: model file")
    return {
        "model_id": str(manifest.get("model_id", "model")), "architecture": str(manifest.get("architecture", "onnx")),
        "class_names": [str(c) for c in class_names], "model_file": model_file, "model_sha256": sha,
        "size_mb": round(model_path.stat().st_size / (1024 * 1024), 2),
    }


def register_model(model_id, *, name, architecture, class_names, size_mb, status, source, description,
                   validation, artifact_dir, model_file, model_sha256) -> None:
    approved = status in ("demo", "validated")
    with store.db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO model_registry (model_id, name, architecture, task, class_count, size_mb,"
            " approved, status, source, description, validation, artifact_dir, model_file, class_names,"
            " model_sha256, deleted, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)",
            (model_id, name, architecture, "image_classification", len(class_names), size_mb, int(approved),
             status, source, description, validation, str(artifact_dir), model_file, json.dumps(class_names),
             model_sha256, store.now()))


def seed_demo_model() -> str | None:
    artifact_dir = config.artifact_dir()
    if not artifact_dir:
        log.warning("MIRAGEHUNTER_ARTIFACT_DIR is not set; starting without the demo model")
        return None
    try:
        meta = read_bundle_metadata(artifact_dir)
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as exc:
        log.error("Demo model not registered: %s", exc)
        return None
    register_model(
        meta["model_id"], name="MobileNetV3-Small · Imagenette (demo)", architecture=meta["architecture"],
        class_names=meta["class_names"], size_mb=meta["size_mb"], status="demo", source="demo",
        description="Reviewed demo model trained on Imagenette (10 classes), exported to ONNX with a passed "
                    "PyTorch-vs-ONNX parity report.",
        validation=None, artifact_dir=str(Path(artifact_dir).resolve()), model_file=meta["model_file"],
        model_sha256=meta["model_sha256"])
    return meta["model_id"]


def get_model_row(model_id) -> dict | None:
    with store.db() as conn:
        row = conn.execute("SELECT * FROM model_registry WHERE model_id = ? AND deleted = 0", (model_id,)).fetchone()
    if row is None:
        return None
    model = dict(row)
    model["class_names"] = json.loads(model["class_names"])
    return model


def get_model(model_id) -> dict | None:
    row = get_model_row(model_id)
    return _model_record(row) if row else None


def list_models() -> list[dict]:
    with store.db() as conn:
        rows = conn.execute("SELECT * FROM model_registry WHERE deleted = 0 ORDER BY source, created_at").fetchall()
    return [_model_record(row) for row in rows]


def disable_model(model_id) -> bool:
    with store.db() as conn:
        cur = conn.execute("UPDATE model_registry SET approved = 0, status = 'disabled' "
                           "WHERE model_id = ? AND deleted = 0", (model_id,))
        return cur.rowcount > 0


def delete_model(model_id) -> bool:
    with store.db() as conn:
        cur = conn.execute("UPDATE model_registry SET deleted = 1, approved = 0 WHERE model_id = ? AND deleted = 0",
                           (model_id,))
        return cur.rowcount > 0


def allowlisted_model_dirs() -> set[str]:
    with store.db() as conn:
        return {row[0] for row in conn.execute("SELECT artifact_dir FROM model_registry")}


# ----------------------------------------------------------------------------- datasets

def read_labels(dataset_dir) -> list[tuple[str, str]]:
    path = Path(dataset_dir) / "labels.csv"
    with open(path, newline="", encoding="utf-8") as stream:
        reader = csv.reader(stream)
        header = next(reader, None)
        if header != ["image_filename", "ground_truth_label"]:
            raise ValueError("labels.csv header must be exactly: image_filename,ground_truth_label")
        return [(row[0], row[1]) for row in reader if row]


def _dataset_record(row) -> dict:
    distribution = json.loads(row["distribution"])
    return {
        "id": row["dataset_id"], "name": row["name"], "format": row["format"], "image_count": row["image_count"],
        "class_count": row["class_count"], "classes": json.loads(row["classes"]),
        "distribution": [{"label": k, "count": v} for k, v in distribution.items()],
        "preview_images": json.loads(row["preview_images"]), "source": row["source"],
        "validation_issues": json.loads(row["validation_issues"]), "updated_at": row["updated_at"],
    }


def register_dataset(dataset_id, *, name, dataset_dir, source) -> dict:
    rows = read_labels(dataset_dir)
    counts = Counter(label for _, label in rows)
    classes = sorted(counts)
    # One preview per class first, then fill up to PREVIEW_COUNT.
    seen, picks = set(), []
    for index, (_, label) in enumerate(rows):
        if label not in seen:
            seen.add(label)
            picks.append(index)
    picks = (picks + [i for i in range(len(rows)) if i not in picks])[:PREVIEW_COUNT]
    previews = [f"/api/datasets/{dataset_id}/images/{i}" for i in picks]
    with store.db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO dataset_registry (dataset_id, name, format, image_count, class_count, classes,"
            " distribution, preview_images, source, validation_issues, dataset_dir, labels_csv, updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (dataset_id, name, "imagenette-labelled", len(rows), len(classes), json.dumps(classes),
             json.dumps({c: counts[c] for c in classes}), json.dumps(previews), source, "[]",
             str(Path(dataset_dir).resolve()), "labels.csv", store.now()))
    return get_dataset(dataset_id)


def seed_demo_dataset() -> str | None:
    dataset_dir = config.dataset_dir()
    if not dataset_dir:
        log.warning("MIRAGEHUNTER_DATASET_DIR is not set; starting without the demo dataset")
        return None
    try:
        register_dataset(config.DEMO_DATASET_ID, name="Imagenette reviewed subset (validation images)",
                         dataset_dir=dataset_dir, source="demo")
    except (OSError, ValueError) as exc:
        log.error("Demo dataset not registered: %s", exc)
        return None
    return config.DEMO_DATASET_ID


def get_dataset_row(dataset_id) -> dict | None:
    with store.db() as conn:
        row = conn.execute("SELECT * FROM dataset_registry WHERE dataset_id = ?", (dataset_id,)).fetchone()
    return dict(row) if row else None


def get_dataset(dataset_id) -> dict | None:
    row = get_dataset_row(dataset_id)
    return _dataset_record(row) if row else None


def list_datasets(model_id: str | None = None) -> list[dict]:
    with store.db() as conn:
        rows = conn.execute("SELECT * FROM dataset_registry ORDER BY source, updated_at").fetchall()
    records = [_dataset_record(row) for row in rows]
    if model_id is None:
        return records
    model = get_model_row(model_id)
    allowed = set(model["class_names"]) if model else set()
    return [r for r in records if set(r["classes"]) <= allowed]


def is_compatible(model_id, dataset_id) -> bool:
    model, dataset = get_model_row(model_id), get_dataset(dataset_id)
    return bool(model and dataset and set(dataset["classes"]) <= set(model["class_names"]))


def dataset_image_path(dataset_id, index: int) -> Path | None:
    row = get_dataset_row(dataset_id)
    if row is None:
        return None
    rows = read_labels(row["dataset_dir"])
    if not 0 <= index < len(rows):
        return None
    root = Path(row["dataset_dir"]).resolve()
    path = (root / rows[index][0]).resolve()
    return path if root in path.parents and path.is_file() else None
