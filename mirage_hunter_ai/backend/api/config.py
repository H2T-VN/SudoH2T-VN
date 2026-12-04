"""Runtime settings read from the environment at call time (tests override via monkeypatch)."""
import os
from pathlib import Path

ALL_TRANSFORMS = ("brightness", "blur", "noise", "jpeg")
# Frontend ids are accepted as aliases of the ai-service strategy names.
STRATEGY_ALIASES = {
    "random": "random", "tpe": "tpe_only", "tpe_only": "tpe_only",
    "linucb": "linucb_only", "linucb_only": "linucb_only", "hybrid": "hybrid",
}
DEFAULT_RUNNER = "app.pipelines.classification:run_classification"
DEMO_DATASET_ID = "imagenette-reviewed-subset"
VERSION = "0.1.0"


def data_dir() -> Path:
    path = Path(os.environ.get("MIRAGEHUNTER_DATA_DIR") or Path(__file__).resolve().parent.parent / "data")
    path.mkdir(parents=True, exist_ok=True)
    return path


def db_path() -> Path:
    return Path(os.environ.get("MIRAGEHUNTER_DB_PATH") or data_dir() / "miragehunter.sqlite3")


def runs_dir() -> Path:
    path = data_dir() / "runs"
    path.mkdir(parents=True, exist_ok=True)
    return path


def uploads_dir() -> Path:
    path = data_dir() / "uploads"
    path.mkdir(parents=True, exist_ok=True)
    return path


def artifact_dir() -> str | None:
    return os.environ.get("MIRAGEHUNTER_ARTIFACT_DIR") or None


def dataset_dir() -> str | None:
    return os.environ.get("MIRAGEHUNTER_DATASET_DIR") or None


def frontend_origins() -> list[str]:
    raw = os.environ.get("FRONTEND_ORIGIN", "http://localhost:5173,http://localhost:3000")
    return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]


def admin_token() -> str | None:
    return os.environ.get("ADMIN_TOKEN") or None


def public_demo() -> bool:
    return os.environ.get("MIRAGEHUNTER_PUBLIC_DEMO", "").lower() in {"1", "true"}


def max_concurrent_jobs() -> int:
    return max(1, int(os.environ.get("MAX_CONCURRENT_JOBS", "1")))


def runner_path() -> str:
    """Import path of the hunt function; tests point this at a fast fake runner."""
    return os.environ.get("MIRAGEHUNTER_RUNNER", DEFAULT_RUNNER)


def smoke_timeout_s() -> int:
    return int(os.environ.get("SMOKE_TIMEOUT_S", "60"))


def max_upload_bytes() -> int:
    return int(os.environ.get("MAX_UPLOAD_MB", "80")) * 1024 * 1024
