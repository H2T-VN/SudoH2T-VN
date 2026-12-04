---
inclusion: always
---

# MirageHunter — Product

MirageHunter is a robustness-testing platform for image classifiers. It applies
controlled transformations — brightness, blur, noise, JPEG compression — to a
model's test images, compares predictions before and after each transform, and
records cases where the prediction changes. The audience is AI engineers who have
a trained model and want to understand how it behaves under realistic degradations.

## MVP features

**Try Demo Model** — run the pre-bundled MobileNetV3-Small model on the Imagenette
subset. The model is served as a verified ONNX artifact; no setup required.

**Test Your Own Model** — upload an ONNX bundle: `model.onnx`,
`model_manifest.json`, `labels.csv`, and an `images/` directory. The backend
validates bundle structure, declared ops, and file size, then runs a smoke
inference in an isolated subprocess with a hard timeout. Bundles that pass
become `validated` and are immediately usable; all subsequent inference for them
also runs in the subprocess. Bundles that fail become `rejected` with a
user-readable reason. Demo models ship as `approved`. Optional operator
actions (disable/delete) require an `ADMIN_TOKEN` from the environment.

**Baseline Evaluation** — evaluate clean accuracy, precision, recall, F1
(macro), confusion matrix (rows = ground truth, columns = prediction), and
per-class error images before any transformations are applied.

**Start AI Hunt** — configure and launch a hunt: transformation set, search
strategy (`random`, `tpe_only`, `linucb_only`, `hybrid`), query budget (0–30
for the wrapper), and seed. The job runs asynchronously; the UI polls for
phase progress.

**Failure Explorer** — browse individual trials: original and transformed image
side by side, ground truth, before/after prediction and confidence, transformation
type and parameters, validity status, and failure classification.

**Report & Regression Test export** — download a summary JSON, full trial CSV,
failure images, and a replayable pytest file that re-runs confirmed failures
against the same model hash.

## Failure taxonomy

| Status | Meaning |
|--------|---------|
| `baseline_incorrect` | Model was already wrong on the clean image; excluded from hunt and failure counts. |
| `candidate` | Prediction or confidence changed after transformation, but trusted label preservation or transform validity is not yet confirmed. |
| `confirmed_failure` | Candidate with label preservation verified by a trusted server-side review process (ground truth present, baseline correct, transform `verified`, post-transform prediction wrong). |
| `not_failed` | Valid trial where the model still predicts the ground truth label; or, when labels are absent, no observed change in prediction. |
| `invalid` | Transform produced an image that failed validity screening; trial excluded from counts. |

Automatic screens (`automatic_validity`) produce `provisionally_valid` at best and
yield `candidate` — never `confirmed_failure`. A browser-supplied `verified=true`
flag is never accepted; validity state must come from a trusted server-side
function bound to the model hash, image hash, and transform parameters.

## Integrity rule

**Never display or write a metric that does not come from a real run.** Use
`NOT_MEASURED` as the explicit placeholder for any value not yet obtained. This
applies to code comments, docstrings, UI copy, and all exported files.

## Extension (time permitting)

Object detection with YOLO-family models, if the team has capacity after MVP.

## Out of scope for this release

Running `.pt`, `.pth`, `.pkl`, or `.keras` files directly; NLP models;
segmentation or time-series tasks; retraining or fine-tuning user models.

## Language

All user-facing text, documentation, and the competition submission must be in
English.
