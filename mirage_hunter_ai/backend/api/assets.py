"""Opaque asset ids for evidence images. Ids are deterministic (uuid5 of job + relative path), so
registration is idempotent; only relative paths are stored and every resolve is checked against the
job's attempt directory."""
import json
import re
import uuid
from pathlib import Path

from api import store

_NS = uuid.uuid5(uuid.NAMESPACE_URL, "miragehunter/assets")
_SAFE_DIR = re.compile(r"^[A-Za-z0-9_.-]+$")
EVIDENCE_FILES = ("original.png", "transformed.png")


def asset_id_for(job_id: str, relative_path: str) -> str:
    return uuid.uuid5(_NS, f"{job_id}/{relative_path}").hex


def asset_url(job_id: str, relative_path: str) -> str:
    return f"/api/hunts/{job_id}/assets/{asset_id_for(job_id, relative_path)}"


def trial_relative_path(trial: dict, filename: str) -> str | None:
    artifact = str(trial.get("artifact_path") or "")
    if not _SAFE_DIR.match(artifact) or artifact in (".", ".."):
        return None
    return f"hunt/{artifact}/{filename}"


def register_assets(job_id: str, attempt_dir, result_json: dict) -> dict[str, str]:
    root = Path(attempt_dir)
    mapping = {}
    for trial in result_json.get("trials", []):
        for filename in EVIDENCE_FILES:
            rel = trial_relative_path(trial, filename)
            if rel and (root / rel).is_file():
                mapping[asset_id_for(job_id, rel)] = rel
    with store.db() as conn:
        conn.executemany("INSERT OR IGNORE INTO asset_map (asset_id, job_id, relative_path) VALUES (?,?,?)",
                         [(aid, job_id, rel) for aid, rel in mapping.items()])
    return mapping


def register_assets_from_attempt(job_id: str, attempt_dir) -> dict[str, str]:
    result = json.loads((Path(attempt_dir) / "hunt" / "result.json").read_text(encoding="utf-8"))
    return register_assets(job_id, attempt_dir, result)


class OutsideAttemptDir(Exception):
    pass


def resolve(job_id: str, asset_id: str) -> Path | None:
    """None when unknown; raises OutsideAttemptDir when the mapping escapes the attempt directory."""
    job = store.get_job(job_id)
    if not job or not job["attempt_dir"]:
        return None
    with store.db() as conn:
        row = conn.execute("SELECT relative_path FROM asset_map WHERE asset_id = ? AND job_id = ?",
                           (asset_id, job_id)).fetchone()
    if row is None:
        return None
    root = Path(job["attempt_dir"]).resolve()
    path = (root / row[0]).resolve()
    if root not in path.parents:
        raise OutsideAttemptDir(asset_id)
    return path if path.is_file() else None
