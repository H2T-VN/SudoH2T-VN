"""Fast stand-in for run_classification used by tests (selected via MIRAGEHUNTER_RUNNER).
Writes the same file layout as ai-service: baseline.json, report.json, hunt/result.json, trial folders."""
import json
import os
import time
from pathlib import Path

import numpy as np
from PIL import Image

from app.evaluation.baseline import EvaluationCancelled
from app.evaluation.fingerprint import pixel_hash

CLASSES = ["n01440764", "n02102040", "n02979186"]
ACTIONS = ["brightness", "blur", "noise", "jpeg"]
MODEL_SHA = os.environ.get("FAKE_MODEL_SHA", "0" * 64)


def run(artifacts, dataset, output, *, strategy="hybrid", queries=5, seed=42, dataset_id="x",
        progress=None, cancelled=None, trusted_local=False):
    mode = os.environ.get("FAKE_RUNNER_MODE", "ok")
    emit = progress or (lambda event: None)
    emit({"phase": "preparing", "completed": 0, "total": 2, "unit": "steps"})
    if mode == "crash":
        os._exit(3)
    if mode == "error":
        raise ValueError(f"Unknown ground_truth_label: zebra in {dataset}/labels.csv")
    root = Path(output)
    root.mkdir(parents=True, exist_ok=False)
    baseline = {"model_id": "fake", "model_sha256": MODEL_SHA, "class_names": CLASSES, "count": 4,
                "inference_queries": 4, "accuracy": 0.75, "macro_f1": 0.7, "baseline_incorrect": 1,
                "per_class": [{"class_index": 0, "class_name": CLASSES[0], "support": 2}],
                "records": [], "eligible_source_ids": ["a", "b", "c"]}
    (root / "baseline.json").write_text(json.dumps(baseline))
    emit({"phase": "baseline", "completed": 4, "total": 4, "unit": "images"})
    if mode == "slow":
        for _ in range(400):
            if cancelled and cancelled():
                raise EvaluationCancelled(0, phase="hunting")
            time.sleep(0.05)
    rng = np.random.default_rng(seed)
    trials = []
    for i in range(queries):
        if cancelled and cancelled():
            break
        original = rng.integers(0, 256, size=(8, 8, 3), dtype=np.uint8)
        transformed = np.clip(original.astype(int) + 10, 0, 255).astype(np.uint8)
        trial_dir = root / "hunt" / f"trial-{i:06d}"
        trial_dir.mkdir(parents=True)
        Image.fromarray(original).save(trial_dir / "original.png")
        Image.fromarray(transformed).save(trial_dir / "transformed.png")
        trial = {"trial_id": i, "query_index": i + 1, "source_image_id": f"images/{i}.png",
                 "action": ACTIONS[i % 4], "severity": float(rng.random()), "strategy": strategy,
                 "class_names": CLASSES, "ground_truth": 0, "original_pred": 0,
                 "transformed_pred": 1 if i % 3 == 0 else 0, "transformed_conf": 0.6,
                 "failure_status": "candidate" if i % 3 == 0 else "not_failed",
                 "model_sha256": MODEL_SHA, "source_sha256": pixel_hash(original),
                 "image_sha256": pixel_hash(transformed), "artifact_path": f"trial-{i:06d}",
                 "physical_parameters": {}}
        (trial_dir / "fingerprint.json").write_text(json.dumps(
            {**trial, "replay_command": f'python -m app.pipelines.replay --case "{trial_dir}"'}))
        trials.append(trial)
        emit({"phase": "hunting", "completed": i + 1, "total": queries, "unit": "queries"})
    status = "cancelled" if cancelled and cancelled() else "completed"
    result = {"run_id": "r", "status": status, "actual_queries": len(trials), "max_queries": queries,
              "trials": trials, "failure_cases": [], "summary": {}}
    (root / "hunt" ).mkdir(exist_ok=True)
    (root / "hunt" / "result.json").write_text(json.dumps(result))
    report = {"status": status, "model_id": "fake", "hunt_result": "hunt/result.json"}
    (root / "report.json").write_text(json.dumps(report))
    emit({"phase": "finished", "completed": 1, "total": 1, "unit": "steps"})
    return report
