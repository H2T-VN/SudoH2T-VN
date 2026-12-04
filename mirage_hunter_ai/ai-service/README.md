# MirageHunter AI library

The library runs ONNX classifiers on labelled images, measures a clean baseline, and searches for failure candidates with controlled image transformations. See the [repository overview](../../README.md) for the web app and the [backend contract](../docs/ai/backend-contract.md) for integration.

## Kiro contribution

On 16 November 2026 the team used Kiro IDE to write the AI specification, review the existing pipeline, and add **53 edge-case tests across 25 topics**. Codex implemented and verified the follow-up fixes. [Kiro journal](../docs/ai/kiro-development-log.md) · [Code review](../docs/ai/kiro-review.md) · [Test suite](tests/test_kiro_edge_cases.py)

## Capabilities

- MobileNetV3-Small on Imagenette for the Kaggle reference run and configurable ONNX image classifiers in reviewed local workspaces.
- Labelled CSV datasets, clean accuracy, macro precision, recall and F1, confusion matrix, and per-image predictions.
- Random, TPE-only, LinUCB-only, and Hybrid strategies. Transformations include brightness, blur, noise, and JPEG compression.
- Fingerprinted evidence, minimization, replay, and pytest export.
- A synchronous pipeline with phase progress and cooperative cancellation. The HTTP health endpoint is available for component checks. The web app calls the backend for jobs.

## Installation and verification

The package supports Python 3.11–3.13. Run from the `ai-service/` directory.

```powershell
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[custom,dev]"
.venv\Scripts\python.exe -m pytest
.venv\Scripts\ruff.exe check app tests tools ../experiments
.venv\Scripts\python.exe tools/export_schemas.py
.venv\Scripts\python.exe tools/build_kaggle_bundle.py
```

Train, export, and run heavy benchmarks on Kaggle. Source changes require rebuilding the bundle and keep the new notebooks in `NOT_RUN` status until they are executed. Published Kaggle metrics are tied to their source hashes. [Kaggle instructions](../experiments/README.md)

## Library entry point

```python
from app.pipelines.classification import run_classification

report = run_classification(
    artifacts="path/to/operator-reviewed-model",
    dataset="path/to/labelled-dataset",
    output="path/to/new-output-directory",
    trusted_local=True,
    dataset_id="registered-dataset-id",
    strategy="hybrid",
    queries=20,
    seed=42,
    progress=print,
    cancelled=lambda: False,
)
```

Use `trusted_local=True` only after operator review. Check that the exported graph, preprocessing, output interpretation, and class order match the original classifier. The local pipeline accepts 0–30 search queries and records both clean evaluation and Hunter's separate eligibility pass in its total inference count.

Use `python -m app.pipelines.classification --help` and `python -m app.pipelines.replay --help` for the CLI. The clone contains source code and instructions. Keep weights and datasets in local artifact directories. Automatic quality checks produce candidates. Confirmation requires the correct label, a correct clean prediction, and review of semantic preservation. [Bundle and dataset format](../docs/ai/custom-classification.md) · [Import record](../docs/ai/monorepo-import.md)
