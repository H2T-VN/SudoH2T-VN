"""Single dispatcher thread: starts queued jobs in creation order while running < MAX_CONCURRENT_JOBS."""
import logging
import threading

from api import config, registry, store, worker

log = logging.getLogger(__name__)


class Dispatcher:
    def __init__(self, poll_s: float = 0.3):
        self.poll_s = poll_s
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._thread: threading.Thread | None = None
        self.handles: dict[str, worker.JobHandle] = {}
        self._lock = threading.Lock()

    def start(self) -> None:
        self._thread = threading.Thread(target=self._loop, name="dispatcher", daemon=True)
        self._thread.start()

    def wake(self) -> None:
        self._wake.set()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread:
            self._thread.join(timeout=5)
        with self._lock:
            handles = list(self.handles.values())
        for handle in handles:
            if handle.process.is_alive():
                handle.process.terminate()
        for handle in handles:  # let monitors record the outcome before the app goes away
            handle.finished.wait(timeout=10)

    def active_count(self) -> int:
        with self._lock:
            return len(self.handles)

    def _finished(self, job_id) -> None:
        with self._lock:
            self.handles.pop(job_id, None)
        self._wake.set()

    def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                self._tick()
            except Exception:  # noqa: BLE001 - the dispatcher must survive one bad job
                log.exception("Dispatcher tick failed")
            self._wake.wait(self.poll_s)
            self._wake.clear()

    def _tick(self) -> None:
        while self.active_count() < config.max_concurrent_jobs() and not self._stop.is_set():
            job = store.next_queued()
            if job is None:
                return
            if not store.mark_running(job["job_id"]):
                # Cancelled while queued (or taken by another writer): close it out and move on.
                store.transition_job(job["job_id"], "cancelled")
                continue
            model = registry.get_model_row(job["model_id"])
            dataset = registry.get_dataset_row(job["dataset_id"])
            if model is None or dataset is None:
                store.transition_job(job["job_id"], "failed", "Hunt failed: model or dataset no longer registered")
                continue
            try:
                handle = worker.launch_job(job, model, dataset, on_finish=self._finished)
            except Exception:  # noqa: BLE001
                log.exception("Could not start job %s", job["job_id"])
                store.transition_job(job["job_id"], "failed", "Hunt failed: worker could not start")
                continue
            with self._lock:
                self.handles[job["job_id"]] = handle
                if handle.finished.is_set():  # finished before we registered it
                    self.handles.pop(job["job_id"], None)
