# Frontend and backend integration with the AI library

This describes the AI handoff from 17 November 2026. The exact HTTP schemas and routes of the integrated app are documented by the FastAPI backend at `/docs`. Browser requests carry registry IDs. The backend resolves those IDs before invoking the library.

```text
Select a model and dataset → create a backend job → run the AI worker
                                                         ↓
Review baseline, progress, and cases ← fetch status and artifacts
```

## Backend responsibilities

- Register models by ID, with artifact directory, display name, task, class order, hash, and approval state. Register datasets by ID, with paths to `images/` and `labels.csv`, access controls, and compatible class mapping.
- Validate that the requester can use the selected pair. Store the job and schedule it. Keep local paths and `trusted_local` on the server.
- Pass progress and cancellation callbacks to `run_classification` from a worker. Give each attempt a new output directory. A hard timeout requires terminating the worker because cancellation is cooperative between inference calls.
- Handle input errors, inference errors, and missing results. Keep internal paths and stack traces out of client errors. Read `report.json`, `baseline.json`, and `hunt/result.json` and paginate large trial collections.
- Map relative paths to authorized asset IDs and export reports, CSVs, images, and replay tests. ZIP validation, size limits, and controlled extraction belong at the backend boundary. See [the worker example](integration/worker_example.py).

The local library wrapper supports 0–30 search queries and the strategies `random`, `tpe_only`, `linucb_only`, and `hybrid`. It uses all four default transformations and a zero minimization budget. The backend can use `HuntConfig` and `run_hunt` directly for a different controlled contract.

The original [AI job request schema](integration/classification-job-request.schema.json) describes the worker boundary. The backend API owns its public request shape. Use registry endpoints to fetch approved models and compatible datasets, then create a hunt. The client uses the returned run ID to poll status, request cancellation, and retrieve the baseline, cases, and exported evidence.

## Frontend responsibilities

Provide sample and reviewed own-model modes. Show only compatible model and dataset pairs. Expose strategy, query budget, and seed, prevent duplicate job submission, and retain the job ID so users can revisit results.

Poll progress while a job runs and stop at terminal states. Show the current phase, phase counters, and cancellation or error status. Present clean accuracy, macro precision, recall, and F1, the per-class results, and clean misclassifications. Confusion matrix rows are ground truth and columns are predictions. Format 0–1 metrics as percentages. Show missing values as unavailable. Map labels through the declared output order.

Show a candidate's original and transformed images, ground truth, before/after predictions, transformation and severity, and review state. Download the report, trial CSV, evidence, and regression tests. An online replay needs a worker endpoint.

The wrapper runs the baseline and hunt in one job. A workflow that waits for approval after baseline needs distinct `evaluate_baseline` and `run_hunt` stages. Macro metrics include every declared class, including classes with no examples in the selected dataset.

## Progress and outcome

```json
{"phase": "baseline", "completed": 1, "total": 3, "unit": "images"}
```

| Phase | What the counter measures |
|---|---|
| `preparing` | Model and dataset loading steps |
| `baseline` | Clean metric evaluations |
| `hunt_baseline` | Clean inferences for source eligibility |
| `hunting` | Search queries used, including failed inferences |
| `finished` | Report saved. Read its status for the outcome. |

Counters reset at phase boundaries. For three images and three search queries, the workflow can use nine inferences: three for clean metrics, three for source eligibility, and three for search. Replay uses additional inference.

- Before baseline completion, `EvaluationCancelled` reports the phase and attempts. Mark the job cancelled and keep incomplete metrics out of the final baseline.
- During search, cancellation retains the available partial result with `status=cancelled`. If no images are eligible, report `no_eligible_sources` and inspect baseline errors.
- Keep runtime errors separate from visual failure candidates. Confirmation requires a reviewed semantic label tied to the model, image, and transform fingerprints. See [evaluation rules](evaluation.md).

## Reference results and acceptance

The [library smoke](integration/local-smoke-response.json) used three labelled images, three queries, 15 progress events, and three successful replays on the trained MobileNet. The [sample trial](integration/local-smoke-trial.json) is a library artifact. The integration should verify real inference, access checks, compatible datasets, cancellation, reload by job ID, isolated retry outputs, and replay with the correct model hash.
