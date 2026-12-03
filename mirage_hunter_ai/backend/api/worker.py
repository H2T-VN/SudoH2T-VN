"""Hunt execution in a spawned child process, plus the monitor and timeout threads that watch it."""
import importlib
import logging
import multiprocessing
import os
import queue as queue_module
import re
import threading
import time
import traceback
from pathlib import Path

from api import assets, config, store

log = logging.getLogger(__name__)
_CTX = multiprocessing.get_context("spawn")
_PATH_RE = re.compile(r"(/[^\s'\"]+)+")


def _user_message(exc: BaseException) -> str:
    """User-readable error without stack traces or server paths."""
    if isinstance(exc, ValueError):
        return "Hunt failed: " + _PATH_RE.sub("<path>", str(exc))[:300]
    return f"Hunt failed: internal error ({exc.__class__.__name__}); see server logs"


def _load_runner():
    module_name, _, func = config.runner_path().partition(":")
    return getattr(importlib.import_module(module_name), func)


def run_job_in_child(job_id, db_path, model_dir, trusted_local, dataset_dir, dataset_id, attempt_dir,
                     strategy, budget, seed, events) -> None:
    """Entry point of the spawned process. Opens its own SQLite connections via store.*."""
    os.environ["MIRAGEHUNTER_DB_PATH"] = db_path
    try:
        from app.evaluation.baseline import EvaluationCancelled
        runner = _load_runner()
        last_check = [0.0, False]

        def cancelled() -> bool:  # called before every inference; poll SQLite at most every 0.25 s
            now = time.monotonic()
            if now - last_check[0] >= 0.25:
                last_check[0], last_check[1] = now, store.is_cancel_requested(job_id)
            return last_check[1]

        kwargs = dict(strategy=strategy, queries=budget, seed=seed, dataset_id=dataset_id,
                      progress=events.put, cancelled=cancelled)
        if trusted_local:
            kwargs["trusted_local"] = True
        try:
            report = runner(model_dir, dataset_dir, attempt_dir, **kwargs)
        except EvaluationCancelled:
            store.transition_job(job_id, "cancelled")
            return
        # Register evidence images before the terminal write, so a client that sees `done` can load them.
        if (Path(attempt_dir) / "hunt" / "result.json").is_file():
            assets.register_assets_from_attempt(job_id, attempt_dir)
        if report.get("status") == "completed":
            store.transition_job(job_id, "done")  # falls back to cancelled if a cancel was requested
        else:
            store.transition_job(job_id, "cancelled")
    except Exception as exc:  # noqa: BLE001 - every failure must reach a terminal state
        traceback.print_exc()
        store.transition_job(job_id, "failed", _user_message(exc))
    finally:
        events.put(None)


class JobHandle:
    def __init__(self, job_id, process, events):
        self.job_id = job_id
        self.process = process
        self.events = events
        self.finished = threading.Event()


def launch_job(job: dict, model: dict, dataset: dict, on_finish=None) -> JobHandle:
    """Spawn the child for a job that is already `running`, then start monitor + timeout threads."""
    job_id = job["job_id"]
    attempt_dir = config.runs_dir() / job_id / "attempt-1"
    attempt_dir.parent.mkdir(parents=True, exist_ok=True)
    store.set_job_attempt_dir(job_id, str(attempt_dir))
    events = _CTX.Queue()
    trusted_local = model["status"] == "validated"  # uploaded bundles that passed smoke inference
    process = _CTX.Process(
        target=run_job_in_child, name=f"hunt-{job_id}", daemon=True,
        args=(job_id, str(config.db_path()), model["artifact_dir"], trusted_local, dataset["dataset_dir"],
              dataset["dataset_id"], str(attempt_dir), job["strategy"], job["budget"], job["seed"], events))
    process.start()
    handle = JobHandle(job_id, process, events)
    threading.Thread(target=_monitor, args=(handle, attempt_dir, on_finish), daemon=True,
                     name=f"monitor-{job_id}").start()
    threading.Thread(target=_timeout, args=(handle, job["timeout_s"]), daemon=True,
                     name=f"timeout-{job_id}").start()
    return handle


def _monitor(handle: JobHandle, attempt_dir: Path, on_finish) -> None:
    job_id, baseline_ready = handle.job_id, False
    try:
        while True:
            try:
                event = handle.events.get(timeout=0.5)
            except queue_module.Empty:
                if not handle.process.is_alive():
                    break
                continue
            batch, done = [], event is None
            while event is not None:
                batch.append(event)
                try:
                    event = handle.events.get_nowait()
                except queue_module.Empty:
                    break
                done = event is None
            if batch:
                store.append_progress_events(job_id, batch)
            if done:
                break
            if not baseline_ready and (attempt_dir / "baseline.json").is_file():
                store.set_job_baseline_ready(job_id)
                baseline_ready = True
        handle.process.join()
        exitcode = handle.process.exitcode
        job = store.get_job(job_id)
        if exitcode != 0 and job and job["status"] in store.ACTIVE:
            store.transition_job(job_id, "failed", f"Worker process exited with code {exitcode}")
            log.error("Job %s worker exited with code %s", job_id, exitcode)
        if not baseline_ready and (attempt_dir / "baseline.json").is_file():
            store.set_job_baseline_ready(job_id)
        if (attempt_dir / "hunt" / "result.json").is_file():
            assets.register_assets_from_attempt(job_id, attempt_dir)
    except Exception:  # noqa: BLE001
        log.exception("Monitor for job %s failed", job_id)
        store.transition_job(job_id, "failed", "Hunt failed: monitor error; see server logs")
    finally:
        handle.finished.set()
        if on_finish:
            on_finish(job_id)


def _timeout(handle: JobHandle, timeout_s: int) -> None:
    if handle.finished.wait(timeout_s):
        return
    if store.transition_job(handle.job_id, "timeout", f"Hunt exceeded the {timeout_s} s time limit"):
        handle.process.terminate()
        log.warning("Job %s timed out after %s s; child terminated", handle.job_id, timeout_s)
