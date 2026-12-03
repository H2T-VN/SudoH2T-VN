"""SQLite job store. Every call opens its own connection, so no connection ever crosses a
thread or process boundary. Terminal transitions are single conditional UPDATEs (first writer wins)."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from api import config

TERMINAL = ("done", "failed", "cancelled", "timeout")
ACTIVE = ("queued", "running")

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
    job_id TEXT PRIMARY KEY,
    model_id TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    strategy TEXT NOT NULL,
    budget INTEGER NOT NULL,
    seed INTEGER NOT NULL,
    transforms TEXT NOT NULL,
    timeout_s INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    attempt_dir TEXT,
    baseline_ready INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT
);
CREATE TABLE IF NOT EXISTS job_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL REFERENCES jobs(job_id),
    phase TEXT NOT NULL,
    completed INTEGER NOT NULL,
    total INTEGER NOT NULL,
    unit TEXT NOT NULL,
    recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_progress_job ON job_progress(job_id, id);
CREATE TABLE IF NOT EXISTS model_registry (
    model_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    architecture TEXT NOT NULL,
    task TEXT NOT NULL,
    class_count INTEGER NOT NULL,
    size_mb REAL NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    source TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    validation TEXT,
    artifact_dir TEXT NOT NULL,
    model_file TEXT NOT NULL DEFAULT '',
    class_names TEXT NOT NULL,
    model_sha256 TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dataset_registry (
    dataset_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'imagenette-labelled',
    image_count INTEGER NOT NULL,
    class_count INTEGER NOT NULL,
    classes TEXT NOT NULL,
    distribution TEXT NOT NULL,
    preview_images TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL,
    validation_issues TEXT NOT NULL DEFAULT '[]',
    dataset_dir TEXT NOT NULL,
    labels_csv TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS asset_map (
    asset_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES jobs(job_id),
    relative_path TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS review_records (
    review_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    failure_id TEXT NOT NULL,
    decision TEXT NOT NULL,
    model_sha256 TEXT NOT NULL,
    source_pixel_hash TEXT NOT NULL,
    transformed_pixel_hash TEXT NOT NULL,
    reviewer_name TEXT,
    reviewed_at TEXT NOT NULL
);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(config.db_path(), timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


@contextmanager
def db():
    conn = connect()
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db() -> None:
    with db() as conn:
        conn.executescript(SCHEMA)


def _job(row) -> dict | None:
    if row is None:
        return None
    job = dict(row)
    job["transforms"] = json.loads(job["transforms"])
    job["cancel_requested"] = bool(job["cancel_requested"])
    job["baseline_ready"] = bool(job["baseline_ready"])
    return job


def create_job(job_id, model_id, dataset_id, strategy, budget, seed, transforms, timeout_s) -> None:
    stamp = now()
    with db() as conn:
        conn.execute(
            "INSERT INTO jobs (job_id, model_id, dataset_id, strategy, budget, seed, transforms, timeout_s,"
            " created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (job_id, model_id, dataset_id, strategy, budget, seed, json.dumps(list(transforms)), timeout_s,
             stamp, stamp))


def get_job(job_id) -> dict | None:
    with db() as conn:
        return _job(conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone())


def list_jobs() -> list[dict]:
    with db() as conn:
        rows = conn.execute("SELECT * FROM jobs ORDER BY created_at DESC, rowid DESC").fetchall()
    return [_job(row) for row in rows]


def count_running() -> int:
    with db() as conn:
        return conn.execute("SELECT COUNT(*) FROM jobs WHERE status = 'running'").fetchone()[0]


def next_queued() -> dict | None:
    with db() as conn:
        return _job(conn.execute(
            "SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at, rowid LIMIT 1").fetchone())


def mark_running(job_id) -> bool:
    """queued -> running; the timeout clock starts at started_at."""
    stamp = now()
    with db() as conn:
        cur = conn.execute(
            "UPDATE jobs SET status = 'running', started_at = ?, updated_at = ? "
            "WHERE job_id = ? AND status = 'queued' AND cancel_requested = 0", (stamp, stamp, job_id))
        return cur.rowcount > 0


def transition_job(job_id, new_status, error_message=None) -> bool:
    """Single conditional UPDATE per terminal state. `done` also requires cancel_requested = 0 and
    falls back to `cancelled`, so a cancel requested before the final write always wins."""
    if new_status not in TERMINAL:
        raise ValueError(f"Not a terminal status: {new_status}")
    stamp = now()
    with db() as conn:
        if new_status == "done":
            cur = conn.execute(
                "UPDATE jobs SET status = 'done', finished_at = ?, updated_at = ? "
                "WHERE job_id = ? AND status IN ('queued', 'running') AND cancel_requested = 0",
                (stamp, stamp, job_id))
            if cur.rowcount > 0:
                return True
            new_status = "cancelled"
        cur = conn.execute(
            "UPDATE jobs SET status = ?, error_message = COALESCE(?, error_message), finished_at = ?, "
            "updated_at = ? WHERE job_id = ? AND status IN ('queued', 'running')",
            (new_status, error_message, stamp, stamp, job_id))
        return cur.rowcount > 0


def set_cancel_requested(job_id) -> None:
    with db() as conn:
        conn.execute("UPDATE jobs SET cancel_requested = 1, updated_at = ? WHERE job_id = ?", (now(), job_id))


def is_cancel_requested(job_id) -> bool:
    with db() as conn:
        row = conn.execute("SELECT cancel_requested FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
    return bool(row and row[0])


def append_progress_event(job_id, event: dict) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO job_progress (job_id, phase, completed, total, unit, recorded_at) VALUES (?,?,?,?,?,?)",
            (job_id, str(event.get("phase", "")), int(event.get("completed", 0)), int(event.get("total", 0)),
             str(event.get("unit", "")), now()))


def append_progress_events(job_id, events: list[dict]) -> None:
    stamp = now()
    with db() as conn:
        conn.executemany(
            "INSERT INTO job_progress (job_id, phase, completed, total, unit, recorded_at) VALUES (?,?,?,?,?,?)",
            [(job_id, str(e.get("phase", "")), int(e.get("completed", 0)), int(e.get("total", 0)),
              str(e.get("unit", "")), stamp) for e in events])


def get_progress_events(job_id) -> list[dict]:
    with db() as conn:
        rows = conn.execute(
            "SELECT phase, completed, total, unit, recorded_at FROM job_progress WHERE job_id = ? ORDER BY id",
            (job_id,)).fetchall()
    return [dict(row) for row in rows]


def set_job_attempt_dir(job_id, attempt_dir: str) -> None:
    with db() as conn:
        conn.execute("UPDATE jobs SET attempt_dir = ?, updated_at = ? WHERE job_id = ?", (attempt_dir, now(), job_id))


def set_job_baseline_ready(job_id) -> None:
    with db() as conn:
        conn.execute("UPDATE jobs SET baseline_ready = 1, updated_at = ? WHERE job_id = ?", (now(), job_id))


def recover_interrupted_jobs() -> list[str]:
    """Startup recovery: runs before the dispatcher starts, so no worker can race these writes."""
    stamp = now()
    with db() as conn:
        ids = [row[0] for row in conn.execute("SELECT job_id FROM jobs WHERE status IN ('queued', 'running')")]
        conn.execute(
            "UPDATE jobs SET status = 'failed', error_message = 'Server restarted; job did not complete', "
            "finished_at = ?, updated_at = ? WHERE status IN ('queued', 'running')", (stamp, stamp))
    return ids
