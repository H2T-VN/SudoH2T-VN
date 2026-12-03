# Implementation Plan: hunt-api

## Overview

Build the Python 3.12 FastAPI backend for MirageHunter following the P1→P2→P3→P4 priority order. Each task produces runnable, tested code that the test-after-write hook can verify immediately. The design uses Python throughout; no language selection is needed.

## Tasks

- [x] 1. Set up backend development environment
  - Create `backend/api/` package with `__init__.py` and `main.py` that instantiates the FastAPI app, registers routers (stubs at this stage), and configures CORS middleware reading `FRONTEND_ORIGIN` from the environment.
  - Create `backend/pyproject.toml` listing `fastapi`, `uvicorn`, `httpx`, `hypothesis`, `pytest`, `pytest-asyncio`, and the ai-service editable dependency (`../ai-service`).
  - Create `backend/tests/conftest.py` providing a synchronous `TestClient` fixture and an `httpx.AsyncClient` fixture so `pytest` can discover and run tests from the first file onwards.
  - Create `backend/tests/test_scaffold.py` with a single smoke test (`GET /health` returns 200 or 404 — not an import error) to confirm the hook passes immediately.
  - Run `python3 -m venv backend/.venv` to create the virtual environment.
  - Run `backend/.venv/bin/pip install -e "../ai-service[dev]" -e ".[dev]"` inside `backend/` to install editable dependencies.
  - Note: the test-after-write hook uses `backend/.venv/bin/python`; the venv must exist and have the packages installed before any other task runs.
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. SQLite job store and core data models
  - [x] 2.1 Implement store.py and schemas.py
    - Implement `backend/api/store.py` with the full SQLite schema (`jobs`, `job_progress`, `model_registry`, `dataset_registry`, `asset_map`, `review_records`) applied via `CREATE TABLE IF NOT EXISTS`.
    - Apply `PRAGMA journal_mode=WAL` and `PRAGMA busy_timeout = 5000` on every connection open; enforce the connection-isolation rule (each process/thread opens its own connection).
    - Implement all public store functions: `create_job`, `get_job`, `list_jobs`, `transition_job` (with the done-path double-write: `AND cancel_requested = 0` guard + fallback `cancelled` write), `set_cancel_requested`, `is_cancel_requested`, `append_progress_event`, `get_progress_events`, `set_job_attempt_dir`, `set_job_baseline_ready`.
    - Implement the startup recovery procedure (lifespan event): query all `queued` or `running` jobs and UPDATE them to `failed` with `error_message = "Server restarted; job did not complete"` before the dispatcher starts.
    - Implement `backend/api/schemas.py` with all Pydantic models: `HealthData`, `ModelRecord`, `DatasetRecord`, `HuntRun`, `HuntFailurePreview`, `HuntResults`, `HuntCreateRequest`, `ReviewRequest`.
    - _Requirements: 5.9, 7.4, 11.1, 11.2_
  - [x] 2.2 Write property test for cancel-requested → never done (Property 1)
    - **Property 1: Cancel-requested jobs never transition to `done`**
    - Use `@given(cancel_before_terminal=st.booleans(), terminal_writer=st.sampled_from(["done","cancelled","failed"]))` against a `tmp_sqlite` fixture.
    - Assert `final_status != "done"` whenever `cancel_requested` is set.
    - **Validates: Requirements 7.4, 11.1**
  - [x] 2.3 Write property test for terminal-state idempotence (Property 2)
    - **Property 2: Terminal-state transitions are idempotent (first writer wins)**
    - Use `@given(statuses=st.lists(st.sampled_from(["done","cancelled","failed","timeout"]), min_size=2, max_size=5))`.
    - Assert first `transition_job` returns `True`, all subsequent calls return `False`, and job status equals the first value.
    - **Validates: Requirements 5.9, 7.4, 11.1**
  - _Requirements: 5.9, 7.4, 11.1, 11.2_

- [x] 3. Document and prepare demo data setup
  - Create `backend/scripts/prepare_demo_data.md` documenting exactly which files the demo needs:
    - For the ONNX bundle: a directory at `MIRAGEHUNTER_ARTIFACT_DIR` containing `model.onnx`, `model_manifest.json`, and a parity report (at least 20 samples).
    - For the dataset: a directory at `MIRAGEHUNTER_DATASET_DIR` containing an `images/` subdirectory with JPEG/PNG files and a `labels.csv`.
    - Demo bundle ZIP SHA256: `41477229674787ce0e61242f9d6e6f89a27f501513ed6befdde4b055f314387b`
    - Demo ONNX model SHA256: `100fd0a6d8c8a30599060a2738f5e1895560e14812221275095913d7c2048e6c`
    - Fetch instructions for retrieving the demo artifacts.
  - Do NOT commit any artifact files; add `MIRAGEHUNTER_ARTIFACT_DIR` and `MIRAGEHUNTER_DATASET_DIR` paths to `.gitignore` if not already present.
  - Verify that the registry seeding in task 4 can run without the demo data present (graceful fallback with a startup warning).
  - _Requirements: 3.1, 4.1, 18.4_

- [x] 4. Model registry and dataset registry
  - [x] 4.1 Implement registry.py and GET /api/models, GET /api/datasets, admin routes
    - Implement `backend/api/registry.py` with `ModelRegistry` and `DatasetRegistry` backed by the SQLite tables in `store.py`.
    - `ModelRegistry.seed_demo`: read the bundle from `MIRAGEHUNTER_ARTIFACT_DIR`, compute SHA256, insert with `source="demo"`, `approved=1`; log a warning and seed an empty registry if the env var is unset or the SHA256 mismatches.
    - `DatasetRegistry.seed_demo`: read from `MIRAGEHUNTER_DATASET_DIR`; populate `image_count`, `class_count`, `classes`, `distribution` from the local manifest; same graceful fallback.
    - Implement `GET /api/models` in `backend/api/routes/models.py` returning all non-deleted `ModelRecord` objects.
    - Implement `GET /api/datasets` in `backend/api/routes/datasets.py` returning all `DatasetRecord` objects; support `?model_id=` filter — include only datasets whose label set is a subset of the model's `class_names`; return 404 when `model_id` is provided but unknown.
    - Implement operator-only `DELETE /api/models/{model_id}` and `PATCH /api/models/{model_id}/disable`: read `ADMIN_TOKEN` from environment; compare `Authorization` header value; return 403 on mismatch; never accept the token in a request body.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 4.4_
  - [x]* 4.2 Write route tests for model and dataset registry
    - Test `GET /api/models` returns empty array when registry is empty.
    - Test `GET /api/datasets?model_id=` with unknown model_id returns 404.
    - Test `DELETE` and `PATCH /disable` return 403 without valid token and 200 with valid token.
    - Test that a disabled model is excluded from `POST /api/hunts` (422).
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 4.3, 4.4_
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 4.4_

- [x] 5. Health check endpoint
  - [x] 5.1 Implement GET /health
    - Implement `GET /health` in `backend/api/routes/health.py` returning `HealthData` with `status`, `service`, `onnx_runtime` (from `onnxruntime.__version__`), `queue` (`"idle"` or `"running"` based on running job count), `ram` (from `psutil` or `/proc/meminfo`), `cpu` (from `psutil`), and `version` (from `pyproject.toml` or hardcoded constant).
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x]* 5.2 Write route test for health endpoint
    - Assert HTTP 200 and all required fields present.
    - Assert `queue` is `"idle"` with no active jobs.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 6. Hunt job creation and worker dispatcher
  - [x] 6.1 Implement POST /api/hunts, worker.py, and dispatcher.py
    - Implement `POST /api/hunts` in `backend/api/routes/hunts.py`: parse `HuntCreateRequest` (extra fields → 422), validate `strategies` has exactly one recognised element, validate `transforms` is `[]` or exactly `["brightness","blur","noise","jpeg"]` (any other non-empty subset → 422 with user-readable message), validate `model_id` and `dataset_id` exist and are approved (422 otherwise), insert a `queued` job via `create_job`, return 202 with `{"job_id": ...}`.
    - Implement `backend/api/worker.py`: `launch_job(job_id, ...)` spawns a `multiprocessing.get_context("spawn").Process`; the child calls `run_classification` with a `progress` callback that puts `{phase, completed, total, unit}` into a `multiprocessing.Queue`, and a `cancelled` callback that calls `is_cancel_requested` from a fresh SQLite connection; on `report["status"] == "completed"` the child calls `transition_job(job_id, "done")` (double-write); on `EvaluationCancelled` or `report["status"] == "cancelled"` calls `transition_job(job_id, "cancelled")`; on any other exception calls `transition_job(job_id, "failed")` and logs the traceback.
    - Implement the monitor thread: drain the progress queue → `append_progress_event`; on queue empty join child; if `child.exitcode != 0` and job still in `queued`/`running`, call `transition_job(job_id, "failed")` with exit-code message; call `set_job_baseline_ready` when a `baseline → finished` progress event is seen.
    - Implement the timeout thread: sleep `timeout_s` seconds from job-start time; call `transition_job(job_id, "timeout")`; terminate child **only** if that UPDATE succeeded (non-zero rows).
    - Implement `backend/api/dispatcher.py`: single background thread polling SQLite for `queued` jobs in creation order; starts new jobs while `running count < MAX_CONCURRENT_JOBS` (env, default 1); transitions job to `running` atomically before spawning.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.14, 5.15, 5.16_
  - [x]* 6.2 Write route tests for hunt creation
    - Test valid request returns 202 and a `job_id`.
    - Test strategies array with two elements → 422.
    - Test transforms with a partial set → 422.
    - Test unknown `model_id` → 422; unknown `dataset_id` → 422.
    - Test extra request field → 422.
    - _Requirements: 5.1, 5.2, 5.3, 5.16_
  - [x]* 6.3 Write property test for failures_over_inference monotonicity (Property derived)
    - **Property: `failures_over_inference` is non-decreasing**
    - Use `@given(trials=st.lists(...))` and assert `result[i] >= result[i-1]` for all `i`.
    - **Validates: Requirements 6.1**
  - [x]* 6.4 Write property test for transform_priority sums to 1.0 (Property derived)
    - **Property: `transform_priority` frequencies sum to 1.0**
    - Use `@given(trials=st.lists(..., min_size=1))` and assert `abs(sum(p["priority"] for p in result) - 1.0) < 1e-6`.
    - **Validates: Requirements 6.1**
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.14, 5.15, 5.16_

- [x] 7. Checkpoint — P1 core verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Job status polling and cancellation
  - [x] 8.1 Implement GET /api/hunts/{id}, GET /api/hunts, POST /api/hunts/{id}/cancel, and serialization.py
    - Implement `GET /api/hunts/{id}` returning the full `HuntRun` shape; while `queued` or `running` return `[]` for `transform_priority`, `tpe_narrowing`, `failures_over_inference`, `logs`, and `null` for `new_failures`; populate deferred fields from `hunt/result.json` after terminal state using the exact derivation rules from the design; return 404 for unknown job.
    - Implement `GET /api/hunts` returning all jobs in reverse creation order with the same shape.
    - Implement `POST /api/hunts/{id}/cancel`: call `set_cancel_requested`; return 202; return 409 if job is already terminal; return 404 if not found.
    - Implement `backend/api/serialization.py`: `completed → done` mapping, `inference_queries → inference_used`, `max_queries/budget → inference_budget`, `strategies[0]` passthrough, deferred-field derivation functions (`compute_failures_over_inference`, `compute_tpe_narrowing`, `compute_transform_priority`).
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x]* 8.2 Write route tests for status polling and cancellation
    - Test `GET /api/hunts/{id}` for `queued`, `running`, and `done` states.
    - Test deferred fields are `[]` while running and populated after done.
    - Test cancel on terminal job → 409; cancel on unknown → 404.
    - Test cancel-then-poll: final status is `cancelled` not `done`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.3, 7.5_
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.2, 7.3, 7.4, 7.5_

- [x] 9. Baseline metrics and hunt results
  - [x] 9.1 Implement GET /api/hunts/{id}/baseline, GET /api/hunts/{id}/results, review.py, and GET /api/hunts/{id}/trials
    - Implement `GET /api/hunts/{id}/baseline`: read `baseline.json` from `attempt_dir`; return 200 with full contents when `baseline_ready=1`; return 202 `{"status":"not_ready"}` otherwise; 404 for unknown job.
    - Implement `GET /api/hunts/{id}/results`: read `hunt/result.json`; compute `HuntResults` with `statuses` counts (using `effective_failure_status`) and `failures` list of `HuntFailurePreview` with `asset_url_original`/`asset_url_transformed` from the asset store; return 202 `{"status":"not_ready"}` when job is not terminal; 404 for unknown job.
    - Implement `backend/api/review.py` with `effective_failure_status(job_id, trial)`: query `review_records` rows matching `(job_id, failure_id)` where server-recomputed hashes match stored hashes; return `confirmed_failure` if any `decision = "preserved"` row matches; otherwise return the original `failure_status`.
    - Implement `GET /api/hunts/{id}/trials`: paginate `hunt/result.json` trials sorted by `query_index`; apply `?status=` filter; cap `limit` at 100; return 422 for negative `offset`; apply `effective_failure_status` per trial.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 11.5_
  - [x]* 9.2 Write route tests for baseline, results, and trials
    - Test baseline returns 202 when not ready, 200 with correct fields when ready.
    - Test results returns 202 when running, 200 with statuses counts when done.
    - Test trials pagination: default offset/limit, `?status=` filter, negative offset → 422, limit capped at 100.
    - Test `baseline_incorrect` trials do not appear in `confirmed_failure_rate` count.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 11.5_

- [x] 10. Asset serving
  - [x] 10.1 Implement assets.py and GET /api/hunts/{id}/assets/{asset_id}
    - Implement `backend/api/assets.py` with `register_assets(job_id, attempt_dir, result_json)` — iterate image file references in `result_json`, assign opaque UUID keys, insert into `asset_map` with `relative_path` only (never absolute); and `resolve(job_id, asset_id)` — look up `relative_path`, join with `attempt_dir`, validate `Path(attempt_dir) in path.parents`, return `None` if outside.
    - `register_assets(job_id, attempt_dir, result_json)` is called exactly ONCE, when the job transitions to a terminal state and `hunt/result.json` is available.
    - It is idempotent: if called multiple times for the same job (e.g., on server restart with recovery), it inserts only new entries (use `INSERT OR IGNORE`).
    - Asset IDs are deterministic: computed as `SHA256(job_id + ":" + relative_file_path)`, truncated to 32 hex chars — so the same file always gets the same asset_id.
    - `GET /api/hunts/{id}/results` reads existing asset_map entries; it does NOT insert rows.
    - Implement `GET /api/hunts/{id}/assets/{asset_id}` in `backend/api/routes/assets.py`: call `resolve`; stream file with correct `Content-Type`; return 403 if path is outside attempt directory; return 404 if `asset_id` unknown.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 11.3_
  - [x]* 10.2 Write asset serving tests
    - Test valid asset returns 200 with file content.
    - Test unknown asset_id returns 404.
    - Test asset_id that resolves outside attempt_dir returns 403.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 11.3_
  - [x]* 10.3 Write property test for registry-only ID resolution (Property 4)
    - **Property 4: Registry-only ID resolution — no path injection**
    - Use `@given(client_id=st.text(min_size=1, max_size=200))` against a fixture registry; assert that if `registry.get(client_id)` returns a record its `artifact_dir` is in the allowlisted set.
    - **Validates: Requirements 10.3, 10.4, 11.3**
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 11.3_

- [x] 11. End-to-end integration test with real demo data
  - Write `backend/tests/test_integration_e2e.py` that runs against the REAL demo bundle and dataset.
  - The test file must skip with a clear message if `MIRAGEHUNTER_ARTIFACT_DIR` or `MIRAGEHUNTER_DATASET_DIR` env vars are not set.
  - Test sequence:
    1. `POST /api/hunts` with `budget=3`, `seed=42`, `strategies=["hybrid"]`, `transforms=[]`
    2. Poll `GET /api/hunts/{id}` until status is `done`, `failed`, or `cancelled` (timeout: 120 seconds)
    3. Assert status is `done`
    4. `GET /api/hunts/{id}/baseline` — assert 200 and `accuracy` field present
    5. `GET /api/hunts/{id}/results` — assert 200 and `statuses` field is a dict with at least one key
    6. Pick the first trial from `GET /api/hunts/{id}/trials` that has an `asset_url_original`; `GET` that asset URL — assert 200
    7. `GET /api/hunts/{id}/export` — assert 200 and response is a ZIP file
  - **Property 3 verification**: submit the same hunt parameters a second time (`seed=42`, same model/dataset/strategy/budget); poll until done; compare the two trial lists — assert they are identical (same `query_index`, `action`, `severity`, `failure_status` for every entry).
  - _Requirements: 11.2 (determinism), 8.1, 9.1, 9.3, 12.1, 14.1_

- [x] 12. Checkpoint — P2 and integration verified
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Failure review and export bundle
  - [x] 13.1 Implement POST /api/hunts/{id}/failures/{failure_id}/review and GET /api/hunts/{id}/export
    - Implement `POST /api/hunts/{id}/failures/{failure_id}/review` in `backend/api/routes/hunts.py`: parse `ReviewRequest` (extra fields → 422); recompute `model_sha256`, `source_pixel_hash`, `transformed_pixel_hash` from server files; look up current failure status using `effective_failure_status(job_id, trial)` — the 409 check uses `effective_failure_status`, NOT the raw `failure_status` from `hunt/result.json`; this means a trial that was `candidate` in the result file but has already been promoted to `confirmed_failure` via a previous review will return 409; return 409 if effective status is not `candidate`; insert into `review_records` (append-only); return `confirmed_failure` from `effective_failure_status` when `decision="preserved"`.
    - Implement `GET /api/hunts/{id}/export` in `backend/api/routes/export.py`: return 202 `{"status":"not_ready"}` if not terminal; 404 for unknown job; build in-memory ZIP with `report.json`, full trial CSV (`trials.csv`), confirmed-failure images (paths from `asset_map` only, inside attempt_dir), and `test_regression.py` referencing model SHA256; stream ZIP with `Content-Disposition: attachment`.
    - `test_regression.py` template: parametrized pytest file that imports the model by SHA256, replays each confirmed-failure trial, and asserts the same failure condition; references `MIRAGEHUNTER_ARTIFACT_DIR` env var.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 14.1, 14.2, 14.3, 14.4, 14.5, 11.4_
  - [x]* 13.2 Write review and export tests
    - Test review with `preserved` → next `effective_failure_status` is `confirmed_failure`.
    - Test review with `not_preserved` → status remains `candidate`.
    - Test duplicate review on same failure appends a second row (no 409).
    - Test review on `confirmed_failure` trial → 409.
    - Test export ZIP contains `report.json`, `trials.csv`, `test_regression.py`.
    - Test export ZIP contains no path-traversal entries.
    - Test export returns 202 while running, 404 for unknown job.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 14.1, 14.2, 14.3, 14.4, 14.5_
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 14.1, 14.2, 14.3, 14.4, 14.5, 11.4_

- [x] 14. ONNX bundle upload and validation (P3)
  - [x] 14.1 Implement upload.py, run_smoke_inference, and POST /api/models
    - Implement `backend/api/upload.py` with `validate_onnx_bundle_zip`: enforce upload size limit before writing; extract to staging dir rejecting `..`, absolute paths, symlinks; enforce max file count and total unpacked size; reject `.pt`, `.pth`, `.pkl`, `.keras`, `.py` entries at extension level (return 422 before any disk write).
    - Implement `run_smoke_inference(bundle_path, timeout_s)`: spawn a `get_context("spawn").Process`; run full ai-service validation stack with `trusted_local=True`; return `(True, "")` on success; return `(False, "Smoke inference timed out after {N} seconds")` on timeout; return `(False, reason)` on other errors.
    - Implement `POST /api/models` in `backend/api/routes/models.py`: accept multipart; call `validate_onnx_bundle_zip`; run graph validation and op-allowlist checks via ai-service; call `run_smoke_inference`; store as `validated` (→ `approved=True`) or `rejected` (→ `approved=False`, `validation=reason`); always return 201 with `ModelRecord`; never assign `demo` status to uploaded bundles.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.10, 15.11, 10.7_
  - [x]* 14.2 Write upload and validation tests
    - Test valid bundle → 201 with `approved=true`.
    - Test ZIP with `../evil` entry → 422 before disk write.
    - Test `.pt` file → 422 before disk write.
    - Test oversized ZIP → 422.
    - Test smoke inference timeout → 201 with `approved=false` and timeout message in `validation`.
    - Test rejected model → `POST /api/hunts` returns 422.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.10, 15.11_
  - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9, 15.10, 15.11, 10.7_

- [x] 15. Dataset upload (P3)
  - [x] 15.1 Implement POST /api/datasets
    - Implement `POST /api/datasets` in `backend/api/routes/datasets.py`: accept ZIP with `images/` subdir (JPEG/PNG only) and `labels.csv` at root; apply same traversal/size checks as model upload; validate image files are valid JPEG/PNG; validate `labels.csv` format (filename column, class name column); store with `source="user"`; return 201 with `DatasetRecord` on success or 422 with `validation_issues` list on failure.
    - _Requirements: 16.1, 16.2, 16.3, 16.4_
  - [x]* 15.2 Write dataset upload tests
    - Test valid ZIP → 201 with DatasetRecord.
    - Test ZIP with symlink entry → 422.
    - Test missing `labels.csv` → 422 with validation_issues.
    - _Requirements: 16.1, 16.2, 16.3, 16.4_
  - _Requirements: 16.1, 16.2, 16.3, 16.4_

- [ ]* 16. Regression test replay (P3)
  - [ ]* 16.1 Implement POST /api/regressions/run
    - Implement `POST /api/regressions/run` in `backend/api/routes/regressions.py`: verify `model_id` exists (404 otherwise); verify model SHA256 matches the hash recorded in the original export (409 on mismatch); create a replay job; return 202 with `job_id`.
    - _Requirements: 17.1, 17.2, 17.3, 17.4_
  - [ ]* 16.2 Write regression replay tests
    - Test regression run with matching SHA256 → 202.
    - Test regression run with mismatched SHA256 → 409.
    - Test regression run with unknown job_id → 404.
    - _Requirements: 17.1, 17.2, 17.3, 17.4_
  - _Requirements: 17.1, 17.2, 17.3, 17.4_

- [ ] 17. Deployment configuration (P4)
  - Write `backend/Dockerfile`: multi-stage or single-stage build from repo root; `COPY ai-service/ ./ai-service` and `COPY backend/ ./backend`; `RUN pip install -e ./ai-service -e ./backend`; `CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]`.
  - Update `docker-compose.yml`: define `backend` service using the new Dockerfile; remove any `backend-service` reference; pass `MIRAGEHUNTER_ARTIFACT_DIR`, `MIRAGEHUNTER_DATASET_DIR`, `FRONTEND_ORIGIN`, `ADMIN_TOKEN` from `.env`; keep the `frontend_new` service unchanged.
  - Update `backend/README.md` or root `README.md`: document the demo ONNX artifact SHA256 and fetch instructions (do NOT commit the artifact); add step-by-step `docker compose up --build` instructions; add Render deployment guide; note RAM usage is `NOT_MEASURED` — add a step to measure it:
    1. Run `docker compose up --build` locally.
    2. Run `docker stats --no-stream` after the backend has processed one hunt.
    3. Record the measured peak RSS in the deployment documentation.
  - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirement IDs for traceability.
- Checkpoints (tasks 7 and 12) validate incremental progress before moving to the next priority tier.
- Property tests (2.1, 2.2, 6.2, 6.3, 10.2) validate universal correctness properties; unit/route tests validate specific examples and edge cases.
- The `spawn` process context (not `fork`) is mandatory for all child processes to avoid SQLite and ONNX Runtime state corruption.
- Never return stack traces or internal paths in HTTP responses; log server-side only.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "3"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3"] },
    { "id": 3, "tasks": ["4.1", "5.1"] },
    { "id": 4, "tasks": ["4.2", "5.2", "6.1", "14.1", "15.1"] },
    { "id": 5, "tasks": ["6.2", "6.3", "6.4", "14.2", "15.2"] },
    { "id": 6, "tasks": ["7"] },
    { "id": 7, "tasks": ["8.1"] },
    { "id": 8, "tasks": ["8.2"] },
    { "id": 9, "tasks": ["9.1"] },
    { "id": 10, "tasks": ["9.2"] },
    { "id": 11, "tasks": ["10.1"] },
    { "id": 12, "tasks": ["10.2", "10.3"] },
    { "id": 13, "tasks": ["13.1"] },
    { "id": 14, "tasks": ["13.2"] },
    { "id": 15, "tasks": ["11"] },
    { "id": 16, "tasks": ["12"] },
    { "id": 17, "tasks": ["16.1"] },
    { "id": 18, "tasks": ["16.2"] },
    { "id": 19, "tasks": ["17"] }
  ]
}
```

## Implementation notes (2026-12-03)

Tasks 1–15 were implemented outside Kiro (Kiro credits ran out after the spec phase); the code follows this
spec and was checked with `pytest` (49 tests, including 5 Hypothesis property tests) and with
`tests/test_integration_real.py` against the real demo ONNX bundle and dataset (passed, including Property 3).

- Task 16 (regression replay endpoint): not implemented (optional). The export ZIP already contains a
  runnable `test_regression.py` that replays every exported case against the model SHA256.
- Task 17: Dockerfile, docker-compose, `render.yaml` and README written; demo data is downloaded at start
  via `DEMO_*_URL` + SHA256. Not yet verified: `docker build` (no Docker on the dev machine) and the Render
  deploy. Peak RAM measured locally: 181 MiB for one 30-query hunt.
- Deviations from design.md, chosen for frontend compatibility (`frontend_new` types):
  `POST /api/hunts` returns 202 with the full `HuntRun` (plus `job_id`), not only `{job_id}`;
  `DatasetRecord.distribution` is `[{label, count}]`; `HuntFailurePreview` and log entries carry both the
  spec fields and the frontend fields; `logs` are returned live while the job runs (design: from SQLite;
  requirement 6.1 asked for `[]` while running); strategy ids `tpe`/`linucb` are accepted as aliases of
  `tpe_only`/`linucb_only`; jobs also store `started_at`/`finished_at` for `elapsed_s`.
