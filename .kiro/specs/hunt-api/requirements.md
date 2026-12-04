# Requirements Document

## Introduction

The `hunt-api` feature is the Python 3.12 FastAPI backend service (package name `api`, source in `backend/`) for the MirageHunter robustness-testing platform. It exposes a REST API that the React frontend consumes, delegates inference to the `ai-service` library in-process (never over HTTP), stores job state in SQLite, and runs `run_classification` in a worker child process (using Python `multiprocessing`) outside the async event loop.

The build order follows four priority tiers so the demo path works first:

- **P1 — Demo flow:** health, registry, hunt lifecycle, worker, progress polling, CORS.
- **P2 — Evidence:** artifact serving, failure review, export bundle.
- **P3 — Test Your Own Model:** ONNX bundle upload, dataset upload, regression replay.
- **P4 — Deployment:** Dockerfile, docker-compose, run instructions.

## FE ↔ AI Library Field Mapping

| Frontend field (HuntConfig / HuntRun) | AI library / backend internal | Mapping rule |
|---------------------------------------|-------------------------------|--------------|
| `strategies: string[]` | `strategy: str` | Backend takes `strategies[0]`; array MUST have exactly one element |
| `budget: number` | `queries: int` | Direct rename; both mean max transformed-image inferences (0–30) |
| `inference_budget: number \| null` | `max_queries` / `queries` | Same value as `budget` echoed back in response |
| `status: "done"` | `report.status = "completed"` | Backend maps `completed → done`; `queued/running/failed/cancelled` unchanged |
| `status: "timeout"` | (no ai-service equivalent) | Backend emits `timeout` when wall-clock limit fires; ai-service never sees it |
| `transform_priority`, `tpe_narrowing`, `failures_over_inference`, `logs` | `hunt/result.json` fields | Empty arrays while running; populated from result file after terminal state |

## Glossary

- **API_Server**: The FastAPI application in `backend/api/`.
- **Worker**: The child process (using Python `multiprocessing`) that calls `run_classification` outside the async event loop. Progress events are communicated by writing to SQLite via the progress callback; cancellation signals are communicated by the cancelled callback reading `cancel_requested` from SQLite.
- **Job**: A unit of work stored in SQLite representing one baseline + hunt run.
- **Model_Registry**: The server-side mapping from `model_id` to a local artifact directory, approval status, metadata, and source (`demo` or `user`).
- **Dataset_Registry**: The server-side mapping from `dataset_id` to a local image directory and labels file, with compatible model metadata.
- **Asset_Store**: The server-side mapping from `asset_id` to a file path inside a job's attempt directory; never exposed as a filesystem path to clients.
- **Attempt_Directory**: A job-scoped subdirectory `/data/runs/{job_id}/{attempt_id}` created fresh for every execution attempt; never reused or resumed.
- **run_classification**: The `app.pipelines.classification.run_classification` function in the ai-service library. Accepts `artifacts`, `dataset`, `output`, and keyword arguments including `strategy`, `queries` (0–30), `seed`, `progress`, and `cancelled`.
- **HuntConfig**: The Pydantic model `app.models.contracts.HuntConfig` used by the ai-service library.
- **EvaluationCancelled**: The exception raised by the ai-service when cancellation is requested during the `preparing` or `baseline` phase.
- **HuntStatus**: The job status as exposed by the API: `queued`, `running`, `done`, `failed`, `cancelled`, `timeout`. The ai-service reports `completed`; the backend maps `completed → done`.
- **ADMIN_TOKEN**: An operator secret read from the environment variable `ADMIN_TOKEN`. Never accepted as a request field.
- **failure_status**: The per-trial classification from the ai-service: `baseline_incorrect`, `candidate`, `confirmed_failure`, `not_failed`, `invalid`.
- **confirmed_failure**: A trial that satisfies all four conditions: ground truth present, baseline prediction correct, transform validity `verified` by a trusted server-side function, and post-transform prediction wrong.

---

## Requirements

### Requirement 1: Development Environment and Package Scaffold

**User Story:** As a developer, I want a reproducible local environment and a runnable package skeleton, so that the test-after-write hook can execute from the first file onwards.

#### Acceptance Criteria

1. THE API_Server SHALL be scaffolded as a Python package named `api` under `backend/api/` with an `__init__.py` and a `main.py` that creates the FastAPI application instance.
2. THE API_Server SHALL declare its dependencies in `backend/pyproject.toml` (or `setup.cfg`) listing FastAPI, Uvicorn, and the ai-service editable dependency (`../ai-service`).
3. WHEN a developer runs `pip install -e "../ai-service[dev]" -e ".[dev]"` inside `backend/`, THE API_Server SHALL import without error.
4. THE API_Server SHALL include a `backend/tests/` directory with a `conftest.py` that provides a `TestClient` fixture so that `pytest` can discover and run tests immediately.

---

### Requirement 2: Health Check

**User Story:** As a platform operator, I want a liveness endpoint, so that load balancers and monitoring tools can confirm the service is running.

#### Acceptance Criteria

1. WHEN a client sends `GET /health`, THE API_Server SHALL respond with HTTP 200 and a JSON body containing at least `status`, `service`, `onnx_runtime`, `queue`, `ram`, `cpu`, and `version` fields.
2. THE API_Server SHALL return the `HealthData` shape matching the frontend type: `{ status?: string; service?: string; onnx_runtime?: string; queue?: string; ram?: string; cpu?: string; version?: string }`.
3. WHEN the Worker queue is idle, THE API_Server SHALL report `queue` as `"idle"`.
4. WHEN the Worker queue has running jobs, THE API_Server SHALL report `queue` as `"running"`.

---

### Requirement 3: Model Registry

**User Story:** As an AI engineer, I want to list available models with their metadata and status, so that I can select a model to run a hunt against.

#### Acceptance Criteria

1. THE Model_Registry SHALL be seeded at startup with the demo MobileNetV3-Small bundle (`model_id: "mobilenetv3-imagenette-v1"`, `source: "demo"`, `approved: true`) resolved from the `MIRAGEHUNTER_ARTIFACT_DIR` environment variable. This directory is NOT committed to the repository; the README SHALL document the SHA256 and fetch instructions.
2. WHEN a client sends `GET /api/models`, THE API_Server SHALL respond with HTTP 200 and a JSON array of `ModelRecord` objects, each containing `id`, `name`, `architecture`, `task`, `class_count`, `size_mb`, `approved`, `source`, `description`, and `validation`.
3. WHILE a model's `approved` field is `false`, THE API_Server SHALL include the model in the list with its current status but SHALL NOT allow it to be used in a new hunt (`POST /api/hunts` referencing it SHALL return HTTP 422).
4. WHEN a client sends `GET /api/models` and no models are registered, THE API_Server SHALL respond with HTTP 200 and an empty JSON array.
5. IF an operator sends `DELETE /api/models/{model_id}` with a valid `ADMIN_TOKEN` in the `Authorization` header, THEN THE Model_Registry SHALL mark the model as deleted and exclude it from subsequent `GET /api/models` responses.
6. IF an operator sends `PATCH /api/models/{model_id}/disable` with a valid `ADMIN_TOKEN`, THEN THE Model_Registry SHALL set `approved: false` for that model.
7. IF a client requests an operator action without a valid `ADMIN_TOKEN`, THEN THE API_Server SHALL respond with HTTP 403.
8. THE API_Server SHALL never accept `ADMIN_TOKEN` as a field in a request body.
9. WHEN an operator disables a model that has a Job currently in `running` or `queued` status, THE API_Server SHALL allow that Job to continue to completion unaffected; the `approved: false` state SHALL apply only to new `POST /api/hunts` requests submitted after the disable.

---

### Requirement 4: Dataset Registry

**User Story:** As an AI engineer, I want to list datasets compatible with a chosen model, so that I can select the right dataset for a hunt.

#### Acceptance Criteria

1. THE Dataset_Registry SHALL be seeded at startup with the Imagenette subset (`dataset_id: "imagenette-reviewed-subset"`, `source: "demo"`) with its image count, class count, class names, and distribution populated from the local manifest, resolved from the `MIRAGEHUNTER_DATASET_DIR` environment variable. This directory is NOT committed to the repository; the README SHALL document fetch instructions.
2. WHEN a client sends `GET /api/datasets`, THE API_Server SHALL respond with HTTP 200 and a JSON array of `DatasetRecord` objects, each containing `id`, `name`, `format`, `image_count`, `class_count`, `classes`, `distribution`, `preview_images`, `source`, `validation_issues`, and `updated_at`.
3. WHEN a client sends `GET /api/datasets?model_id={model_id}`, THE API_Server SHALL respond with only the datasets whose label set is a subset of or equal to the model's `class_names`; a dataset is compatible when every label it contains appears in the model's `class_names` list (the ai-service `load_labelled_dataset` maps each ground-truth label through that list and fails only on labels not present in it). Datasets covering fewer classes than the model are valid; only datasets containing a label absent from the model's `class_names` SHALL be excluded.
4. IF `model_id` is provided but not found in the Model_Registry, THEN THE API_Server SHALL respond with HTTP 404.

---

### Requirement 5: Hunt Job Lifecycle (P1 — Demo Flow)

**User Story:** As an AI engineer, I want to create a hunt job that runs asynchronously, so that the UI stays responsive while inference executes in the background.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/hunts` with a valid request body, THE API_Server SHALL store a new Job with status `queued`, respond with HTTP 202 and a JSON body containing `job_id`, and enqueue the job for the Worker child process — without blocking on inference.
2. THE API_Server SHALL accept `strategies` as an array containing EXACTLY ONE value from `["random", "tpe_only", "linucb_only", "hybrid"]`; any other array length or unrecognized value SHALL return HTTP 422. THE API_Server SHALL accept `transforms` as either an empty array `[]` (meaning "all four transforms: `brightness`, `blur`, `noise`, `jpeg`") or as the full set of exactly those four transform names; any other non-empty subset SHALL return HTTP 422 with a user-readable message explaining the constraint. THE API_Server SHALL NEVER silently ignore a user-supplied transforms list.
3. THE API_Server SHALL accept the following request fields: `model_id` (string), `dataset_id` (string), `strategies` (string array), `transforms` (string array), `budget` (integer 0–30), `seed` (integer), `timeout_s` (integer). Unknown fields SHALL be rejected with HTTP 422.
4. WHEN the Worker starts executing a Job, THE API_Server SHALL transition the Job status from `queued` to `running`.
5. WHEN `run_classification` returns successfully, THE API_Server SHALL transition the Job status from `running` to `done` (mapping the ai-service's `completed` value to `done`).
6. WHEN `run_classification` raises `EvaluationCancelled`, THE API_Server SHALL transition the Job status to `cancelled` and store the phase and partial inference count.
7. WHEN `run_classification` returns with `status = "cancelled"`, THE API_Server SHALL transition the Job status to `cancelled` with the partial counters.
8. WHEN `run_classification` raises any unhandled exception, THE API_Server SHALL transition the Job status to `failed` and log the full error server-side without exposing the stack trace or internal path in the API response.
9. WHEN the Job's wall-clock execution time exceeds `timeout_s`, THE API_Server SHALL mark the Job as `timeout` and terminate the worker child process for that job. IF `run_classification` completes successfully or returns with a `cancelled` status at the same instant the `timeout_s` threshold is reached, THE API_Server SHALL honour the completion or cancellation result when it is already available before the timeout check fires; `timeout` SHALL only be applied when no result was produced before the deadline. Every transition to a terminal state (`done`, `cancelled`, `failed`, `timeout`) SHALL be implemented as a single conditional SQL UPDATE of the form `UPDATE jobs SET status = :new_status WHERE job_id = :id AND status IN ('queued', 'running')`; the first writer wins and any subsequent terminal write for the same job is a no-op (zero rows updated). The timeout monitor SHALL terminate the child process ONLY if its own timeout-status write succeeded (non-zero rows updated); if the write was a no-op, the child process has already finished and the monitor SHALL take no further action.
10. THE API_Server SHALL enforce a maximum concurrency limit on simultaneously `running` Jobs; additional enqueued jobs SHALL remain `queued` until a slot is available.
11. THE API_Server SHALL map the `strategies` array from the frontend request to the `strategy` string expected by `run_classification`, using the first element of the array; if the array contains exactly one recognized strategy string, it SHALL use that string.
12. THE API_Server SHALL map the `budget` field from the frontend request to the `queries` parameter of `run_classification`.
13. THE API_Server SHALL pass a unique Attempt_Directory path (`/data/runs/{job_id}/{attempt_id}`) to `run_classification` for each execution attempt. THE API_Server SHALL never reuse or resume an existing Attempt_Directory.
14. THE API_Server SHALL supply a `cancelled` callback to `run_classification` that returns `True` when `cancel_requested` is set on the Job.
15. THE API_Server SHALL supply a `progress` callback to `run_classification` that persists the latest `{"phase", "completed", "total", "unit"}` event to the Job record in SQLite.
16. IF `model_id` or `dataset_id` in the request is not in the server-side registry or is not approved, THEN THE API_Server SHALL respond with HTTP 422 and a user-readable message.

---

### Requirement 6: Job Status and Progress Polling

**User Story:** As an AI engineer, I want to poll a job's current state and phase progress, so that the UI can show live feedback without a persistent connection.

#### Acceptance Criteria

1. WHEN a client sends `GET /api/hunts/{id}`, THE API_Server SHALL respond with HTTP 200 and a JSON body matching `HuntRun`: `run_id`, `status` (using `HuntStatus` values), `progress` (fraction 0.0–1.0 or null), `inference_used`, `inference_budget`, `elapsed_s`, `model_id`, `dataset_id`, `strategies`, `transforms`, `logs`, `failures_over_inference`, `transform_priority`, `tpe_narrowing`, and `new_failures`. WHILE the job is `queued` or `running`, the response SHALL return empty arrays `[]` for `transform_priority`, `tpe_narrowing`, `failures_over_inference`, and `logs`, and `null` (or `[]`) for `new_failures`; these fields SHALL only be populated from `hunt/result.json` after the job reaches a terminal state. THE API_Server SHALL NEVER fabricate or extrapolate values for these fields during execution. After the job reaches a terminal state and `hunt/result.json` is available, THE API_Server SHALL populate these fields using the following exact derivation rules, where each trial record in `hunt/result.json` has the fields `query_index` (integer), `action` (string — the transform kind), `severity` (float), and `failure_status` (string from the taxonomy): `failures_over_inference` SHALL be a list of cumulative counts of trials with `failure_status` in `{candidate, confirmed_failure}`, ordered by `query_index` ascending, with one entry per query index such that entry at position i is the count of candidate-or-confirmed_failure trials up to and including query index i; `tpe_narrowing` SHALL be a list of `{ step: query_index, strength: severity }` objects in `query_index` ascending order, one per trial; `transform_priority` SHALL be a list of `{ transform: action, priority: frequency }` objects, one per distinct `action` value, where `frequency = (count of trials with that action) / (total trial count)` — `priority` represents selection frequency and NOT a learned score (LinUCB internal scores are not exported); `logs` SHALL be the persisted progress events from the SQLite job record (the `{phase, completed, total, unit}` callback payloads) with their recorded timestamps, in chronological order; `new_failures` SHALL be the list of `HuntFailurePreview` objects for all trials with `failure_status` in `{candidate, confirmed_failure}`. These derivation rules define the exact computation; the backend MUST NOT invent any other formula or proxy value.
2. WHEN a client sends `GET /api/hunts`, THE API_Server SHALL respond with HTTP 200 and a JSON array of all jobs in reverse creation order, each with the same `HuntRun` shape.
3. THE API_Server SHALL map the ai-service `inference_queries` counter to `inference_used` and `max_queries` / `budget` to `inference_budget` in the response.
4. IF the job ID does not exist, THEN THE API_Server SHALL respond with HTTP 404.
5. WHEN the phase is `hunting`, THE API_Server SHALL set `progress` to `completed / total` for the current phase; in other phases it SHALL set `progress` to `null`.

---

### Requirement 7: Job Cancellation

**User Story:** As an AI engineer, I want to cancel a running hunt, so that I can free resources when results are no longer needed.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/hunts/{id}/cancel`, THE API_Server SHALL set `cancel_requested = true` on the Job record and respond with HTTP 202.
2. WHEN `cancel_requested` is `true` and the Worker calls the `cancelled` callback, THE API_Server SHALL return `True` from the callback, causing `run_classification` to cooperatively terminate.
3. IF the Job is already in a terminal state (`done`, `failed`, `cancelled`, `timeout`) when `POST /api/hunts/{id}/cancel` is received, THEN THE API_Server SHALL respond with HTTP 409 and a user-readable message.
4. THE API_Server SHALL check `cancel_requested` before writing any terminal state; a Job with `cancel_requested = true` SHALL transition to `cancelled`, never to `done`. Every transition to a terminal state (`done`, `cancelled`, `failed`, `timeout`) SHALL be implemented as a single conditional SQL UPDATE of the form `UPDATE jobs SET status = :new_status WHERE job_id = :id AND status IN ('queued', 'running')`; the first writer wins and any subsequent terminal write for the same job is a no-op (zero rows updated), ensuring no race between the cancellation path and any other terminal write. (See also Requirement 11 — correctness property 1.)
5. IF the job ID does not exist, THEN THE API_Server SHALL respond with HTTP 404.

---

### Requirement 8: Baseline Metrics

**User Story:** As an AI engineer, I want to retrieve clean baseline metrics for a completed hunt, so that I can understand model accuracy before transformations are applied.

#### Acceptance Criteria

1. WHEN a client sends `GET /api/hunts/{id}/baseline` and the baseline phase has completed, THE API_Server SHALL respond with HTTP 200 and the content of `baseline.json` from the Attempt_Directory, including `accuracy`, `macro_precision`, `macro_recall`, `macro_f1`, `confusion_matrix` (rows = ground truth, columns = prediction), and `per_class` metrics.
2. WHEN a client sends `GET /api/hunts/{id}/baseline` and the baseline phase has not yet completed, THE API_Server SHALL respond with HTTP 202 and a JSON body `{ "status": "not_ready" }`.
3. THE API_Server SHALL never return partial baseline metrics as a completed result; cancellation during the baseline phase SHALL yield HTTP 202 `not_ready` for this endpoint.
4. IF the job ID does not exist, THEN THE API_Server SHALL respond with HTTP 404.

---

### Requirement 9: Hunt Results and Trial Listing

**User Story:** As an AI engineer, I want to retrieve hunt summary and browse individual trials, so that I can explore where the model failed under transformations.

#### Acceptance Criteria

1. WHEN a client sends `GET /api/hunts/{id}/results` and the job has reached a terminal state, THE API_Server SHALL respond with HTTP 200 and `HuntResults`: `run_id`, `statuses` (counts by `failure_status`), and `failures` (array of `HuntFailurePreview` for all `confirmed_failure` and `candidate` trials). Each `HuntFailurePreview` SHALL include `asset_url_original` and `asset_url_transformed` fields containing the `/api/hunts/{id}/assets/{asset_id}` URLs for the original and transformed images respectively, resolved by the Asset_Store.
2. WHEN a client sends `GET /api/hunts/{id}/results` and the job is still `queued` or `running`, THE API_Server SHALL respond with HTTP 202 and `{ "status": "not_ready" }`.
3. WHEN a client sends `GET /api/hunts/{id}/trials`, THE API_Server SHALL respond with HTTP 200 and a paginated JSON array of trials, defaulting to `offset=0` and `limit=20`.
4. THE API_Server SHALL support filtering trials by `?status=` using any value from the failure taxonomy (`baseline_incorrect`, `candidate`, `confirmed_failure`, `not_failed`, `invalid`).
5. THE API_Server SHALL support `?offset=` and `?limit=` query parameters for pagination; `limit` SHALL be capped at 100.
6. THE API_Server SHALL reject pagination requests where `offset` is negative with HTTP 422, unconditionally.
6. `baseline_incorrect` trials SHALL be listed separately from hunt trial results and SHALL NOT contribute to `confirmed_failure_rate`.

---

### Requirement 10: CORS and Security Constraints

**User Story:** As a platform operator, I want the API to enforce CORS and security policies, so that only the configured frontend can call it and no internal details leak.

#### Acceptance Criteria

1. THE API_Server SHALL restrict CORS to the origin specified by the `FRONTEND_ORIGIN` environment variable and SHALL NOT allow `*` in a production configuration.
2. THE API_Server SHALL never return a stack trace or internal filesystem path in an HTTP error response body; it SHALL log the full detail server-side and return only a user-readable message.
3. THE API_Server SHALL never accept a `model_id`, `dataset_id`, or `asset_id` that is not present in the server-side registry; client-supplied IDs SHALL be validated against the allowlist before any file operation.
4. THE API_Server SHALL never accept a filesystem path from a client in any request field.
5. THE API_Server SHALL never accept a client-supplied `verified` boolean or any equivalent field that could bypass server-side validity logic.
6. THE API_Server SHALL read `ADMIN_TOKEN` exclusively from the environment and SHALL never accept it as a request field.
7. THE API_Server SHALL refuse uploads of `.pt`, `.pth`, `.pkl`, `.keras`, and Python source files at the content-type and extension level before writing any bytes to disk.

---

### Requirement 11: Correctness Properties (Invariants)

**User Story:** As a platform engineer, I want verifiable correctness invariants enforced at runtime and covered by property tests, so that critical safety constraints cannot be violated by race conditions or unexpected inputs.

#### Acceptance Criteria

1. THE API_Server SHALL guarantee that a Job with `cancel_requested = true` NEVER transitions to status `done`; the terminal state SHALL be `cancelled` or `failed`. This invariant is enforced by implementing every terminal-state transition as a single conditional SQL UPDATE of the form `UPDATE jobs SET status = :new_status WHERE job_id = :id AND status IN ('queued', 'running')`; the first writer wins, any subsequent write is a no-op, and the timeout monitor SHALL terminate the child process only when its own status write succeeds (non-zero rows updated). (Property: once `cancel_requested` is set, `done` is unreachable.)
2. THE API_Server SHALL guarantee that two hunt jobs submitted with the same `model_id`, `dataset_id`, `strategy`, `budget`, and `seed` produce identical trial lists in the same order, provided the model artifact and dataset have not changed. (Property: determinism.)
3. THE API_Server SHALL guarantee that every client-supplied `model_id`, `dataset_id`, and `asset_id` is resolved exclusively from the server-side registry and never interpreted as a filesystem path. (Property: no path injection.)
4. THE API_Server SHALL guarantee that validity state for a trial is never set by a client-supplied flag; `confirmed_failure` requires the server-side oracle to have recorded `validity.status == "verified"` bound to the model hash, image hash, and transform parameters. (Property: no client-side verification bypass.)
5. THE API_Server SHALL guarantee that `baseline_incorrect` images are excluded from the hunt schedule, from `confirmed_failure_rate`, and from all hunt failure counts; they SHALL be reported separately in the baseline result. (Property: baseline_incorrect isolation.)

---

### Requirement 12: Artifact Serving (P2 — Evidence)

**User Story:** As an AI engineer, I want to retrieve original and transformed images for each trial, so that I can visually inspect failures in the Failure Explorer.

#### Acceptance Criteria

1. WHEN a client sends `GET /api/hunts/{id}/assets/{asset_id}`, THE Asset_Store SHALL resolve `asset_id` to a file within that job's Attempt_Directory and THE API_Server SHALL stream the file with the appropriate `Content-Type`.
2. IF `asset_id` resolves to a path outside the job's Attempt_Directory, THEN THE API_Server SHALL respond with HTTP 403.
3. IF `asset_id` does not exist in the Asset_Store, THEN THE API_Server SHALL respond with HTTP 404.
4. THE API_Server SHALL never construct a file path from raw client input; path resolution SHALL go through the Asset_Store mapping only.

---

### Requirement 13: Failure Review (P2 — Evidence)

**User Story:** As a platform operator, I want to promote a candidate trial to confirmed_failure after server-side semantic review, so that the failure taxonomy remains trustworthy.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/hunts/{id}/failures/{failure_id}/review` with `{ "decision": "preserved" | "not_preserved" | "uncertain", "reviewer_name": string (optional) }`, THE API_Server SHALL recompute the model hash, source image pixel hash, and transformed image pixel hash from its own files (never from client-supplied values), store the review decision bound to those three hashes alongside an optional `reviewer_name` and timestamp, and ONLY when `decision == "preserved"` and the trial's existing `failure_status` is `candidate` SHALL promote the status to `confirmed_failure`.
2. WHEN `decision == "not_preserved"` or `decision == "uncertain"`, THE API_Server SHALL leave the trial's `failure_status` as `candidate` and record the review outcome.
3. THE API_Server SHALL NEVER accept a client-supplied `verified: true` flag or any boolean bypass as the basis for promoting a trial; the review function SHALL be executed server-side.
4. IF the trial's current `failure_status` is not `candidate` — including trials already in `confirmed_failure` state — THEN THE API_Server SHALL respond with HTTP 409 and SHALL NOT store the review.
5. IF the job ID or failure ID does not exist, THEN THE API_Server SHALL respond with HTTP 404.
6. Authentication is NOT required for the review endpoint; THE API_Server SHALL store an optional `reviewer_name` string and SHALL NOT require a user identity.

---

### Requirement 14: Export Bundle (P2 — Evidence)

**User Story:** As an AI engineer, I want to download a full evidence package, so that I can share results and run regression tests offline.

#### Acceptance Criteria

1. WHEN a client sends `GET /api/hunts/{id}/export` and the job is in a terminal state, THE API_Server SHALL respond with a ZIP archive containing: `report.json`, the full trial CSV, all confirmed-failure images, and a replayable `test_regression.py` pytest file.
2. THE `test_regression.py` file SHALL reference the model by SHA256 hash and SHALL be runnable with `pytest` after setting `MIRAGEHUNTER_ARTIFACT_DIR`.
3. WHEN a client sends `GET /api/hunts/{id}/export` and the job is not yet in a terminal state, THE API_Server SHALL respond with HTTP 202 and `{ "status": "not_ready" }`.
4. THE API_Server SHALL only include files that reside within that job's Attempt_Directory in the ZIP archive; path traversal entries SHALL be excluded.
5. IF the job ID does not exist, THEN THE API_Server SHALL respond with HTTP 404.

---

### Requirement 15: ONNX Bundle Upload and Validation (P3 — Test Your Own Model)

**User Story:** As an AI engineer, I want to upload my own ONNX model bundle, so that I can test it for robustness without operator pre-registration.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/models` with a valid ONNX bundle, THE API_Server SHALL enforce a maximum upload size before writing any bytes to disk.
2. THE API_Server SHALL accept only `.onnx` model files; it SHALL reject `.pt`, `.pth`, `.pkl`, `.keras`, and Python source files at the content-type and extension level.
3. WHEN the upload is a ZIP archive, THE API_Server SHALL extract it to a staging directory, reject any entry containing path traversal (`..`), absolute paths, or symlinks, and enforce a maximum file count and total unpacked size before moving to the working directory.
4. THE API_Server SHALL run the ai-service graph validation (`validate_self_contained_graph`) and op-allowlist checks on the extracted bundle.
5. THE API_Server SHALL run a smoke inference on the bundle in an isolated subprocess with a hard timeout. WHEN the subprocess exits cleanly, THE Model_Registry SHALL record the model as `validated`. WHEN the subprocess times out, THE Model_Registry SHALL record the model as `rejected` with a user-readable reason stating the timeout duration (e.g. "Smoke inference timed out after {N} seconds"); a subprocess timeout SHALL NEVER leave the model in any state other than `rejected`. WHEN the subprocess exits with an error (non-timeout), THE Model_Registry SHALL record the model as `rejected` with a user-readable reason describing the error.
6. THE API_Server SHALL return HTTP 201 with the `ModelRecord` (including `validation` field) when the bundle is stored, regardless of whether validation passed or failed.
7. WHILE a model's status is `rejected`, THE API_Server SHALL prevent it from being used in a new hunt and SHALL return HTTP 422 if attempted.
8. THE API_Server SHALL map bundle statuses to the `ModelRecord.approved` field as follows: `demo` and `validated` bundles SHALL set `approved: true`; `rejected` bundles SHALL set `approved: false`. For uploaded bundles specifically, only `validated` status (not `demo`) sets `approved: true`; the `demo` status is never assigned to an uploaded bundle.
9. THE API_Server SHALL populate the `ModelRecord.validation` field with the user-readable rejection reason when `approved: false`.
10. THE API_Server SHALL set `source: "user"` for all uploaded bundles and `source: "demo"` for pre-registered demo models.
11. THE `demo` approval status is reserved exclusively for models seeded by the backend at startup from `MIRAGEHUNTER_ARTIFACT_DIR`. An uploaded bundle SHALL ONLY receive status `validated` (after successful smoke inference) or `rejected` (after failed smoke inference or graph validation). THE API_Server SHALL NEVER assign `demo` status to an uploaded bundle.

---

### Requirement 16: Dataset Upload (P3 — Test Your Own Model)

**User Story:** As an AI engineer, I want to upload my own labelled image dataset, so that I can test a custom model against my own images.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/datasets` with a ZIP archive, THE API_Server SHALL extract it to a staging directory, rejecting any entry with path traversal (`..`), absolute paths, or symlinks; verify the ZIP contains an `images/` subdirectory with JPEG/PNG files only and a `labels.csv` file at the root; enforce maximum file count and total unpacked size limits before moving to the working directory; and validate that image files are valid JPEG or PNG and that `labels.csv` conforms to the expected format (image filename, class name columns).
2. THE API_Server SHALL enforce upload size and file count limits before writing any bytes to disk.
3. WHEN validation succeeds, THE Dataset_Registry SHALL record the dataset with `source: "user"` and respond with HTTP 201 and the `DatasetRecord`.
4. WHEN validation fails, THE API_Server SHALL respond with HTTP 422 and a list of `validation_issues` without storing the bundle.

---

### Requirement 17: Regression Test Replay (P3 — Test Your Own Model)

**User Story:** As an AI engineer, I want to re-run an exported regression test against the same model hash, so that I can verify no failures have been silently fixed or introduced.

#### Acceptance Criteria

1. WHEN a client sends `POST /api/regressions/run` with a `job_id` and a `model_id`, THE API_Server SHALL verify that the model's current SHA256 matches the hash recorded in the original export.
2. WHEN the hash matches, THE API_Server SHALL create a new Job that replays the exported failure cases against the same model and return HTTP 202 with a `job_id`.
3. WHEN the hash does not match, THE API_Server SHALL respond with HTTP 409 with a message stating the model artifact has changed.
4. IF the `job_id` or `model_id` does not exist in the registry, THEN THE API_Server SHALL respond with HTTP 404.

---

### Requirement 18: Deployment Configuration (P4)

**User Story:** As a developer, I want a Dockerfile and updated docker-compose configuration, so that the full platform can be run locally with a single command.

#### Acceptance Criteria

1. THE API_Server SHALL provide a `backend/Dockerfile` that builds from the repository root, copies `ai-service/` and `backend/` into the image, installs both packages, and starts the Uvicorn server.
2. THE API_Server SHALL be included in `docker-compose.yml` alongside `frontend_new`, replacing any reference to the deprecated `backend-service/`.
3. THE `docker-compose.yml` SHALL pass `MIRAGEHUNTER_ARTIFACT_DIR`, `MIRAGEHUNTER_DATASET_DIR`, `FRONTEND_ORIGIN`, and `ADMIN_TOKEN` to the backend container via environment variables.
4. THE API_Server documentation SHALL state where the ONNX demo artifact comes from (SHA256 reference and fetch instructions) and SHALL NOT commit the artifact to the repository.
5. THE API_Server README SHALL include step-by-step instructions to run the full stack locally using `docker compose up --build`.
6. THE API_Server deployment documentation SHALL include instructions for deploying to a public container host (e.g. Render) with a documented service URL.
7. THE deployment documentation SHALL note memory constraints for ONNX CPU inference (recommended minimum: 1 GB RAM) and advise operators to check the host plan limits.
