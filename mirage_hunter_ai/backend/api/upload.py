"""Upload safety for "Test Your Own Model": ZIP checks before extraction, smoke inference in a spawned
subprocess with a hard timeout. This bounds damage from a bad bundle; it is not a full sandbox."""
import csv
import io
import multiprocessing
import queue as queue_module
import shutil
import stat
import zipfile
from pathlib import Path, PurePosixPath

from PIL import Image

_CTX = multiprocessing.get_context("spawn")
BLOCKED_EXTENSIONS = {".pt", ".pth", ".pkl", ".pickle", ".keras", ".ckpt", ".py", ".pyc", ".so", ".dll", ".exe",
                      ".sh", ".bat", ".h5", ".joblib"}
MODEL_ALLOWED_EXTENSIONS = {".onnx", ".json", ".txt", ".md"}
DATASET_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


class UploadRejected(ValueError):
    def __init__(self, message: str, issues: list[str] | None = None):
        super().__init__(message)
        self.issues = issues or [message]


def check_zip(data: bytes, *, max_files: int, max_unpacked: int, allowed_ext: set[str] | None) -> zipfile.ZipFile:
    """Inspect every entry before anything is extracted."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise UploadRejected("Upload must be a valid ZIP archive") from exc
    infos = [info for info in archive.infolist() if not info.is_dir()]
    if not infos:
        raise UploadRejected("ZIP archive is empty")
    if len(infos) > max_files:
        raise UploadRejected(f"ZIP archive has {len(infos)} files; the limit is {max_files}")
    if sum(info.file_size for info in infos) > max_unpacked:
        raise UploadRejected(f"ZIP archive unpacks to more than {max_unpacked // (1024 * 1024)} MiB")
    for info in archive.infolist():
        name = info.filename
        parts = PurePosixPath(name).parts
        if name.startswith(("/", "\\")) or "\\" in name or ".." in parts or (parts and ":" in parts[0]):
            raise UploadRejected(f"ZIP entry has an unsafe path: {name}")
        if stat.S_ISLNK(info.external_attr >> 16):
            raise UploadRejected(f"ZIP entry is a symlink: {name}")
        if info.is_dir() or "__MACOSX" in parts or parts[-1].startswith("."):
            continue
        suffix = PurePosixPath(name).suffix.lower()
        if suffix in BLOCKED_EXTENSIONS:
            raise UploadRejected(f"File type {suffix} is not accepted; only ONNX bundles are supported")
        if allowed_ext is not None and suffix not in allowed_ext:
            raise UploadRejected(f"Unexpected file in bundle: {name}")
    return archive


def extract(archive: zipfile.ZipFile, target: Path) -> Path:
    """Extract checked entries; returns the bundle root (the archive root or its single top folder)."""
    target.mkdir(parents=True, exist_ok=False)
    for info in archive.infolist():
        parts = PurePosixPath(info.filename).parts
        if info.is_dir() or "__MACOSX" in parts or parts[-1].startswith("."):
            continue
        destination = target.joinpath(*parts)
        destination.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(info) as source, open(destination, "wb") as sink:
            shutil.copyfileobj(source, sink)
    entries = [p for p in target.iterdir()]
    if len(entries) == 1 and entries[0].is_dir():
        return entries[0]
    return target


# ----------------------------------------------------------------------------- smoke inference

def _smoke_child(bundle_path: str, results) -> None:
    try:
        import numpy as np

        from app.models.configurable_classifier import load_classifier
        model = load_classifier(bundle_path, trusted_local=True)  # full validation stack still runs
        rng = np.random.default_rng(0)
        image = rng.integers(0, 256, size=(256, 256, 3), dtype=np.uint8)
        probabilities = model.predict(image)
        if len(probabilities) != len(model.class_names):
            raise ValueError("Output size does not match class names")
        results.put(("ok", {"model_id": model.model_id, "model_sha256": model.model_sha256,
                            "class_names": list(model.class_names)}))
    except Exception as exc:  # noqa: BLE001 - report every failure as a rejection reason
        results.put(("error", f"{exc.__class__.__name__}: {exc}"[:400]))


def run_smoke_inference(bundle_path: Path, timeout_s: int) -> tuple[bool, str, dict]:
    results = _CTX.Queue()
    process = _CTX.Process(target=_smoke_child, args=(str(bundle_path), results), daemon=True)
    process.start()
    process.join(timeout_s)
    if process.is_alive():
        process.terminate()
        process.join(5)
        return False, f"Smoke inference timed out after {timeout_s} seconds", {}
    try:
        kind, payload = results.get(timeout=2)
    except queue_module.Empty:
        return False, f"Smoke inference process exited with code {process.exitcode}", {}
    if kind == "ok":
        return True, "", payload
    return False, f"Validation failed: {payload}".replace(str(bundle_path), "<bundle>"), {}


# ----------------------------------------------------------------------------- datasets

def validate_dataset_dir(root: Path, *, max_images: int = 100) -> list[str]:
    issues = []
    labels = root / "labels.csv"
    if not labels.is_file():
        return ["labels.csv is missing at the archive root"]
    if not (root / "images").is_dir():
        issues.append("images/ folder is missing")
    try:
        with open(labels, newline="", encoding="utf-8") as stream:
            rows = list(csv.reader(stream))
    except (OSError, UnicodeDecodeError):
        return issues + ["labels.csv must be UTF-8 CSV"]
    if not rows or rows[0] != ["image_filename", "ground_truth_label"]:
        return issues + ["labels.csv header must be exactly: image_filename,ground_truth_label"]
    body = [row for row in rows[1:] if row]
    if not body:
        issues.append("labels.csv has no rows")
    if len(body) > max_images:
        issues.append(f"Dataset has {len(body)} images; the limit is {max_images}")
    seen = set()
    for number, row in enumerate(body, start=2):
        if len(row) != 2 or not row[1].strip():
            issues.append(f"labels.csv line {number}: expected image_filename,ground_truth_label")
            continue
        name = row[0]
        parts = PurePosixPath(name).parts
        if not name.startswith("images/") or ".." in parts or name in seen:
            issues.append(f"labels.csv line {number}: image must be a unique path inside images/")
            continue
        seen.add(name)
        if PurePosixPath(name).suffix.lower() not in DATASET_IMAGE_EXTENSIONS:
            issues.append(f"labels.csv line {number}: only JPEG/PNG images are accepted")
            continue
        path = root.joinpath(*parts)
        try:
            with Image.open(path) as image:
                if image.format not in ("JPEG", "PNG"):
                    raise OSError("format")
                image.verify()
        except (OSError, SyntaxError):
            issues.append(f"labels.csv line {number}: {name} is missing or not a valid JPEG/PNG")
        if len(issues) >= 20:
            issues.append("Too many issues; stopped checking")
            break
    return issues
