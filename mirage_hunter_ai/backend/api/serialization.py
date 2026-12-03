"""Translate job rows + ai-service output files into the frontend HuntRun / HuntResults shapes."""
from collections import Counter
from datetime import datetime, timezone

from api import assets, registry, review, store

FAILURE_LIKE = ("candidate", "confirmed_failure")
PHASE_LABELS = {
    "preparing": "Loading model and dataset", "baseline": "Clean baseline evaluation",
    "hunt_baseline": "Hunt baseline pass", "hunting": "Adaptive hunting", "finished": "Finished",
}


def compute_failures_over_inference(trials: list[dict]) -> list[int]:
    count, out = 0, []
    for trial in sorted(trials, key=lambda t: t["query_index"]):
        if trial["failure_status"] in FAILURE_LIKE:
            count += 1
        out.append(count)
    return out


def compute_tpe_narrowing(trials: list[dict]) -> list[dict]:
    return [{"step": t["query_index"], "strength": t["severity"]}
            for t in sorted(trials, key=lambda t: t["query_index"])]


def compute_transform_priority(trials: list[dict]) -> list[dict]:
    if not trials:
        return []
    counts = Counter(t["action"] for t in trials)
    return [{"transform": action, "priority": n / len(trials)} for action, n in counts.items()]


def _parse(ts: str | None) -> datetime | None:
    return datetime.fromisoformat(ts) if ts else None


def _elapsed(job: dict) -> float | None:
    start = _parse(job.get("started_at"))
    if start is None:
        return None
    end = _parse(job.get("finished_at")) or datetime.now(timezone.utc)
    return round((end - start).total_seconds(), 2)


def _log_entry(event: dict) -> dict:
    label = PHASE_LABELS.get(event["phase"], event["phase"])
    message = f"{label}: {event['completed']}/{event['total']} {event['unit']}"
    return {"timestamp": event["recorded_at"], "message": message, "level": "info", **{
        k: event[k] for k in ("phase", "completed", "total", "unit")}}


def _compact_logs(events: list[dict]) -> list[dict]:
    """Keep the first and last event of each phase plus every hunting step (hunts are <= 30 queries)."""
    keep = []
    for i, event in enumerate(events):
        prev_phase = events[i - 1]["phase"] if i else None
        next_phase = events[i + 1]["phase"] if i + 1 < len(events) else None
        if event["phase"] == "hunting" or event["phase"] != prev_phase or event["phase"] != next_phase:
            keep.append(event)
    return keep


def failure_preview(job_id: str, trial: dict) -> dict:
    class_names = trial.get("class_names") or []

    def name(index):
        return registry.display_name(class_names[index]) if isinstance(index, int) and 0 <= index < len(
            class_names) else None

    original_rel = assets.trial_relative_path(trial, "original.png")
    transformed_rel = assets.trial_relative_path(trial, "transformed.png")
    original_url = assets.asset_url(job_id, original_rel) if original_rel else None
    transformed_url = assets.asset_url(job_id, transformed_rel) if transformed_rel else None
    failure_id = str(trial.get("trial_id"))
    ground_truth, predicted = name(trial.get("ground_truth")), name(trial.get("transformed_pred"))
    return {
        "failure_id": failure_id, "source_image_id": str(trial.get("source_image_id", "")),
        "failure_status": trial["failure_status"], "action": trial.get("action", ""),
        "severity": float(trial.get("severity", 0.0)),
        "asset_url_original": original_url, "asset_url_transformed": transformed_url,
        "id": failure_id, "label": f"{ground_truth} → {predicted}" if ground_truth else str(predicted),
        "transform": trial.get("action", ""), "thumbnail": transformed_url, "state": trial["failure_status"],
        "ground_truth": ground_truth, "original_pred": name(trial.get("original_pred")),
        "transformed_pred": predicted, "transformed_conf": trial.get("transformed_conf"),
    }


def hunt_run(job: dict) -> dict:
    events = store.get_progress_events(job["job_id"])
    last = events[-1] if events else None
    status = job["status"]
    progress = None
    inference_used = 0
    hunting = [e for e in events if e["phase"] == "hunting"]
    if hunting:
        inference_used = hunting[-1]["completed"]
    if last and last["phase"] == "hunting" and last["total"]:
        progress = last["completed"] / last["total"]
    data = {
        "job_id": job["job_id"], "run_id": job["job_id"], "status": status, "progress": progress,
        "phase": last["phase"] if last else None, "inference_used": inference_used,
        "inference_budget": job["budget"], "elapsed_s": _elapsed(job), "model_id": job["model_id"],
        "dataset_id": job["dataset_id"], "strategies": [job["strategy"]], "transforms": job["transforms"],
        "seed": job["seed"], "timeout_s": job["timeout_s"], "logs": [_log_entry(e) for e in _compact_logs(events)],
        "failures_over_inference": [], "transform_priority": [], "tpe_narrowing": [], "new_failures": None,
        "baseline_ready": job["baseline_ready"], "error_message": job.get("error_message"),
        "created_at": job["created_at"],
    }
    if status in store.TERMINAL:
        if status == "done":
            data["progress"] = 1.0
        result = review.load_result(job)
        if result is not None:
            trials = review.with_effective_statuses(job["job_id"], result.get("trials", []))
            data["inference_used"] = int(result.get("actual_queries", inference_used))
            data["failures_over_inference"] = compute_failures_over_inference(trials)
            data["tpe_narrowing"] = compute_tpe_narrowing(trials)
            data["transform_priority"] = compute_transform_priority(trials)
            data["new_failures"] = [failure_preview(job["job_id"], t) for t in trials
                                    if t["failure_status"] in FAILURE_LIKE]
    return data


def hunt_results(job: dict) -> dict:
    result = review.load_result(job) or {"trials": []}
    baseline = review.load_baseline(job) or {}
    trials = review.with_effective_statuses(job["job_id"], result.get("trials", []))
    statuses = {status: 0 for status in review.FAILURE_STATUSES}
    for trial in trials:
        statuses[trial["failure_status"]] = statuses.get(trial["failure_status"], 0) + 1
    baseline_incorrect = int(baseline.get("baseline_incorrect", 0))
    statuses["baseline_incorrect"] = baseline_incorrect  # counted once per source image, not per trial
    return {
        "run_id": job["job_id"], "statuses": statuses, "baseline_incorrect": baseline_incorrect,
        "failures": [failure_preview(job["job_id"], t) for t in trials if t["failure_status"] in FAILURE_LIKE],
    }


TRIAL_FIELDS = ("trial_id", "query_index", "source_image_id", "action", "severity", "strategy",
                "physical_parameters", "ground_truth", "original_pred", "original_conf", "transformed_pred",
                "transformed_conf", "confidence_delta", "margin", "validity_status", "validity_reason",
                "failure_status", "original_failure_status", "model_sha256", "source_sha256", "image_sha256",
                "latency_ms", "timestamp")


def trial_view(job_id: str, trial: dict) -> dict:
    view = {key: trial.get(key) for key in TRIAL_FIELDS}
    class_names = trial.get("class_names") or []
    for key in ("ground_truth", "original_pred", "transformed_pred"):
        index = trial.get(key)
        view[f"{key}_label"] = (registry.display_name(class_names[index])
                                if isinstance(index, int) and 0 <= index < len(class_names) else None)
    for key, filename in (("asset_url_original", "original.png"), ("asset_url_transformed", "transformed.png")):
        rel = assets.trial_relative_path(trial, filename)
        view[key] = assets.asset_url(job_id, rel) if rel else None
    return view
