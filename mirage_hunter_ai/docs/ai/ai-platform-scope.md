# AI testing platform implementation record

This record compares the original [team proposal](references/product-readme-supplied.md), supplied on 17 November 2026, with work verified at the time. The proposal records the product goals.

## Verified before the platform extension

| Area | Evidence |
|---|---|
| Demo model | MobileNetV3-Small with 10 Imagenette classes, fine-tuned for eight epochs on Kaggle. Held-out accuracy was 96.80% on 500 images. |
| Export | ONNX CPU inference matched native top-1 predictions on all 32 development images. The downloaded artifacts passed hash verification. |
| Hunter | Random, conditional TPE, contextual LinUCB, and Hybrid LinUCB with per-family TPE. Supported transformations include brightness, blur, noise, and JPEG compression. |
| Benchmark | Twelve Kaggle runs used 2,400 search queries and produced 75 candidate records. Zero failures were confirmed. |
| Replay | The workflow saves images, metadata, and fingerprints, and supports minimization, replay, and pytest export. |
| Kiro | Recorded evidence covers specifications, steering, code review, and 53 edge-case tests. |

The original demo adapter used the MobileNet/Imagenette contract. The configurable adapter extends the library to reviewed classifiers with compatible ONNX exports.

## Custom classifier extension

Codex added explicit preprocessing and class metadata, checks for labelled image bundles, baseline metrics and per-image results, and a CLI for the load, baseline, hunt, and export pipeline. Worker-owned callbacks provide phase progress and cooperative cancellation. Cancellation before the baseline finishes leaves the report incomplete. Cancellation during a hunt retains the available partial result.

At this stage, 166 tests passed and Ruff was clean. The trained MobileNet ran through the configurable adapter on three labelled images. A second worker-call smoke recorded 15 progress events and replayed three trials. These are compatibility checks. [Custom classifier contract](custom-classification.md) · [Measured smoke](platform-local-validation.json) · [Worker response](integration/local-smoke-response.json)

## Responsibilities documented at handoff

- AI verifies export parity and metadata, evaluates additional classifiers, and reviews candidate semantics. The Kiro extension review was prepared and had no new execution record.
- Backend owns registration, permissions, ZIP handling, job controls, resource limits, and artifact access.
- Frontend owns model and dataset selection, progress, baseline metrics, candidate evidence, and report download.
- The current integration uses a reviewed local workspace for custom ONNX and a curated public MobileNet demo. Browser callers do not control model trust. Object detection requires its own evaluator.
- Historical Kaggle metrics belong to their recorded source hashes. Rebuilt notebooks remain `NOT_RUN_FOR_THIS_SOURCE_VERSION` until executed. [Kaggle run records](kaggle-run-status.json)
