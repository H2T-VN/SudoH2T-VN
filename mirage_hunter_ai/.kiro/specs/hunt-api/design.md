# Design Document

## Overview

The `hunt-api` feature is the Python 3.12 FastAPI backend for MirageHunter. It bridges the React frontend and the `ai-service` library, managing asynchronous hunt jobs, registries, artifact serving, and export.

**Core responsibilities:**
- Expose a REST API consumed by the React SPA.
- Delegate all inference to `app.pipelines.classification.run_classification` (from `ai-service`) in an isolated child process.
- Persist job state, progress events, and registry data in SQLite.
- Enforce all security invariants: no path injection, no client-supplied validity flags, registry-only lookups, CORS restriction.

**Build order (priority tiers):**
- **P1 — Demo flow:** scaffolding, health, model/dataset registry, hunt lifecycle, worker, progress polling, cancel, baseline, results, trials, CORS.
- **P2 — Evidence:** artifact serving, failure review, export bundle.
- **P3 — Test Your Own Model:** ONNX bundle upload, dataset upload, regression replay.
- **P4 — Deployment:** Dockerfile, docker-compose, Render deployment guide.

---

## Architecture

### High-level component diagram

```mermaid
graph TD
    FE["React SPA\n(frontend_new)"]
    BE["FastAPI App\n(backend/api)"]
    WM["Worker Monitor Thread\n(per job)"]
    WP["Worker Child Process\n(get_context('spawn').Process)"]
    AI["ai-service library\n(app.pipelines.classification)"]
    DB[("SQLite\n(jobs / registries)")]
    FS["Attempt Directory\n(/data/runs/{job_id}/{attempt_id})"]

    FE -->|HTTP REST| BE
    BE -->|spawn| WP
    BE -->|monitor thread reads Queue, writes SQLite| WM
    WM -->|reads progress Queue| WP
    WP -->|imports and calls| AI
    WP -->|writes output files| FS
    BE -->|reads/writes| DB
    WM -->|writes progress rows| DB
    BE -->|serves files| FS
```

### Worker lifecycle

`POST /api/hunts` inserts a `queued` row in SQLite and returns 202 immediately — it does not start the child process directly.

A single **dispatcher thread** runs in the main process and polls SQLite for `queued` jobs in creation order. It starts a new job only while the count of `running` jobs is strictly less than `MAX_CONCURRENT_JOBS` (read from env, default 1). When the dispatcher picks a job:

1. It transitions the job from `queued` to `running` via an atomic SQL UPDATE.
2. The **timeout clock starts at this moment** (not at enqueue time).
3. It spawns the child process and starts the companion monitor thread.

A companion **monitor thread** (one per job) reads from a `multiprocessing.Queue` written by the child's progress callback, flushes each progress event into SQLite, and joins the child process on completion (see crash-handling below). A **timeout thread** (also per job) sleeps for `timeout_s` seconds from the moment the job transitions to `running`, then attempts `transition_job(job_id, "timeout")`; if that UPDATE succeeds (non-zero rows updated) it calls `child.terminate()`.

```mermaid
sequenceDiagram
    participant API as FastAPI Route
    participant Disp as Dispatcher Thread
    participant DB as SQLite
    participant Monitor as Monitor Thread
    participant Child as Worker Child Process
    participant AI as run_classification

    API->>DB: INSERT job (queued)
    API-->>API: return 202 immediately
    Disp->>DB: poll for queued jobs
    Disp->>DB: UPDATE job (queued → running); timeout clock starts
    Disp->>Child: Process.start()
    Disp->>Monitor: start(queue, job_id)
    Child->>AI: run_classification(progress=queue_put, cancelled=read_db)
    AI-->>Child: progress event
    Child->>Monitor: queue.put(event)
    Monitor->>DB: UPDATE job progress
    AI-->>Child: EvaluationCancelled / return report
    Child->>DB: conditional UPDATE status (done/cancelled/failed)
    Monitor->>Child: join()
    Monitor->>DB: (crash) transition_job("failed") if exitcode != 0 and no terminal written
    Monitor->>DB: (timeout) conditional UPDATE status → timeout
    Monitor->>Child: Process.terminate() only if UPDATE succeeded
```

### Cancellation flow

The `cancelled()` callback (passed to `run_classification`) reads `cancel_requested` from SQLite. The child process polls it between inference calls. The final terminal-state write always goes through `transition_job`, which uses the `done`-specific double-write form: the `done` path includes `AND cancel_requested = 0`, so a concurrent cancellation set before or during the final write causes the `done` attempt to fail and the fallback `cancelled` write to succeed. For all other terminal states the standard `UPDATE … WHERE status IN ('queued', 'running')` applies — first writer wins.

---

## Components and Interfaces

### FastAPI application (`backend/api/main.py`)

Creates the FastAPI app, registers routers, configures CORS middleware, and initialises the SQLite schema and registries on startup.

```python
app = FastAPI(title="MirageHunter API")
app.add_middleware(CORSMiddleware, allow_origins=[FRONTEND_ORIGIN], ...)
app.include_router(health_router)
app.include_router(models_router, prefix="/api")
app.include_router(datasets_router, prefix="/api")
app.include_router(hunts_router, prefix="/api")
app.include_router(assets_router, prefix="/api")
app.include_router(export_router, prefix="/api")
app.include_router(regressions_router, prefix="/api")
```

### Router modules

| Module | Prefix | Routes |
|--------|--------|--------|
| `api/routes/health.py` | `/` | `GET /health` |
| `api/routes/models.py` | `/api` | `GET /api/models`, `POST /api/models`, `DELETE /api/models/{id}`, `PATCH /api/models/{id}/disable` |
| `api/routes/datasets.py` | `/api` | `GET /api/datasets`, `POST /api/datasets` |
| `api/routes/hunts.py` | `/api` | `GET /api/hunts`, `POST /api/hunts`, `GET /api/hunts/{id}`, `POST /api/hunts/{id}/cancel`, `GET /api/hunts/{id}/baseline`, `GET /api/hunts/{id}/results`, `GET /api/hunts/{id}/trials`, `POST /api/hunts/{id}/failures/{fid}/review` |
| `api/routes/assets.py` | `/api` | `GET /api/hunts/{id}/assets/{asset_id}` |
| `api/routes/export.py` | `/api` | `GET /api/hunts/{id}/export` |
| `api/routes/regressions.py` | `/api` | `POST /api/regressions/run` |

### Job store (`api/store.py`)

Thin wrapper around `sqlite3` with these public functions:

```python
def create_job(job_id, model_id, dataset_id, strategy, budget, seed, transforms, timeout_s) -> None
def get_job(job_id) -> dict | None
def list_jobs() -> list[dict]            # reverse creation order
def transition_job(job_id, new_status, from_statuses=("queued", "running")) -> bool  # True if rows updated > 0
def set_cancel_requested(job_id) -> None
def is_cancel_requested(job_id) -> bool
def append_progress_event(job_id, event: dict) -> None
def get_progress_events(job_id) -> list[dict]
def set_job_attempt_dir(job_id, attempt_dir: str) -> None
def set_job_baseline_ready(job_id) -> None
```

`transition_job` implements two distinct SQL forms depending on the target status:

- **For `done`:** executes `UPDATE jobs SET status = 'done' WHERE job_id = :id AND status IN ('queued', 'running') AND cancel_requested = 0`. If this UPDATE affects 0 rows and `cancel_requested = 1`, it immediately executes `UPDATE jobs SET status = 'cancelled' WHERE job_id = :id AND status IN ('queued', 'running')` as a fallback. Returns `True` if either write succeeded (non-zero rows updated).
- **For all other terminal states** (`cancelled`, `failed`, `timeout`): executes `UPDATE jobs SET status = :new_status WHERE job_id = :id AND status IN ('queued', 'running')` and returns whether any row was updated.

All terminal-state writes go through this function.

### Worker (`api/worker.py`)

```python
def launch_job(job_id: str, model_path: str, dataset_path: str, attempt_dir: str,
               strategy: str, budget: int, seed: int, timeout_s: int) -> None
```

Called by the dispatcher thread after it transitions the job to `running`. Spawns a `multiprocessing.get_context("spawn").Process` that calls `run_classification`. The dispatcher thread then starts:

1. A **monitor thread** that drains a `multiprocessing.Queue` of progress events, writes them to SQLite, joins the child process, and handles crash recovery (see below).
2. A **timeout thread** that sleeps for `timeout_s` seconds (measured from when the job entered `running`), then attempts `transition_job(job_id, "timeout")`. If that succeeds, it calls `child.terminate()`.

The child process:
- Calls `run_classification` with a `progress` callback that puts `{phase, completed, total, unit}` into the queue, and a `cancelled` callback that calls `is_cancel_requested` from SQLite.
- On completion (ai-service `report["status"] == "completed"`), attempts `transition_job(job_id, "done")`. Because `transition_job` for `done` checks `cancel_requested = 0`, if cancellation was requested concurrently the write falls through to `cancelled` automatically.
- When `run_classification` returns a report where `report["status"] == "cancelled"`, the child treats this identically to `EvaluationCancelled`: it attempts the `done` write (which the `cancel_requested = 0` guard blocks) then falls through to `transition_job(job_id, "cancelled")` with partial counters.
- On `EvaluationCancelled`, calls `transition_job(job_id, "cancelled")`.
- On any exception, calls `transition_job(job_id, "failed")` and logs the full traceback server-side.

The child writes ai-service output to `attempt_dir`; the monitor thread calls `set_job_baseline_ready(job_id)` once it sees a `"baseline"` → `"finished"` phase transition (or reads `baseline.json` existence).

After the monitor thread's `child.join()` returns, the monitor checks the child's exit code:
- If `child.exitcode != 0` AND `get_job(job_id)["status"]` is still `queued` or `running` (no terminal state was written by the child), the monitor calls `transition_job(job_id, "failed")` and logs a message such as `"Worker process exited with code {exitcode}"`.
- If `child.exitcode == 0` or a terminal state has already been written, the monitor takes no further action.

### SQLite cross-process safety

Every SQLite connection in the backend applies the following two PRAGMAs on open, before any other statement:

```sql
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout = 5000;
```

WAL mode allows concurrent readers and a single writer without blocking, which is necessary when the main app process, the monitor thread, the worker child process, and any smoke-inference subprocess all write to the same database file. `busy_timeout` causes SQLite to retry for up to 5 seconds before returning `SQLITE_BUSY`, preventing transient lock contention from causing write failures.

**Connection isolation rule:** each process and each persistent thread opens its own SQLite connection. Connections are **never** shared across process boundaries. In particular:
- The main FastAPI app opens its own connection (or connection pool).
- Each worker child process opens a fresh connection after being spawned.
- Each smoke-inference subprocess opens its own connection.
- The monitor thread and timeout thread each use their own connection.

### Registry (`api/registry.py`)

```python
class ModelRegistry:
    def seed_demo(artifact_dir: str) -> None
    def get(model_id: str) -> ModelRecord | None
    def list_all() -> list[ModelRecord]
    def register(record: ModelRecord) -> None
    def disable(model_id: str) -> None           # requires ADMIN_TOKEN
    def delete(model_id: str) -> None            # requires ADMIN_TOKEN
    def is_approved(model_id: str) -> bool

class DatasetRegistry:
    def seed_demo(dataset_dir: str) -> None
    def get(dataset_id: str) -> DatasetRecord | None
    def list_compatible(model_id: str) -> list[DatasetRecord]
    def register(record: DatasetRecord) -> None
```

Both registries are backed by SQLite tables and loaded at startup.

### Asset store (`api/assets.py`)

Maps opaque UUIDs to absolute paths inside a job's attempt directory. The store persists mappings in SQLite.

```python
def register_assets(job_id: str, attempt_dir: str, result_json: dict) -> dict[str, str]
  # Returns {asset_id: relative_path} for all image files in the result
def resolve(job_id: str, asset_id: str) -> Path | None
  # Returns absolute path only if it stays inside attempt_dir; None otherwise
```

A resolved path is validated with `Path(attempt_dir) in path.parents` before serving.

### Effective failure status (`api/review.py`)

`hunt/result.json` is NEVER modified by the backend. The effective failure status of a trial is computed by the function `effective_failure_status(job_id, trial)`:

1. Query all `review_records` rows for `(job_id, failure_id)` where the server-recomputed `model_sha256`, `source_pixel_hash`, and `transformed_pixel_hash` match those stored in the review row (hash-bound reviews only; stale reviews from a different model or image version are ignored).
2. If any matching review row has `decision = 'preserved'`, the effective status is `confirmed_failure`.
3. Otherwise, the original `failure_status` from `hunt/result.json` is returned unchanged.

This function is the single source of truth used by `/results`, `/trials`, the `statuses` counts in `HuntResults`, and the export bundle. The `review_records` table stores full history (no uniqueness constraint on `(job_id, failure_id)`); each call to the review endpoint appends a new row.

### Upload validator (`api/upload.py`)

```python
def validate_onnx_bundle_zip(upload: UploadFile, staging_dir: Path) -> Path
  # Extracts ZIP to staging_dir, checks traversal/symlinks, enforces limits
  # Returns extracted bundle path
def run_smoke_inference(bundle_path: Path, timeout_s: int) -> tuple[bool, str]
  # Runs in isolated subprocess using multiprocessing.get_context("spawn").Process;
  # returns (success, reason)
def validate_dataset_zip(upload: UploadFile, staging_dir: Path) -> Path
```

> **`spawn` context note:** both the hunt worker process and the smoke-inference subprocess use `multiprocessing.get_context("spawn").Process` instead of the default `fork`-based process creation. The `spawn` context starts a fresh Python interpreter, which avoids inheriting open file descriptors, SQLite connections, and ONNX Runtime session state from the parent process. On Linux, `fork` with open SQLite connections can cause database corruption; `spawn` eliminates this risk.

### FE↔BE field mapping layer

A thin serialisation layer in `api/serialization.py` translates ai-service internal names to frontend type names:

| ai-service / internal | Frontend (`HuntRun`) | Rule |
|---|---|---|
| `report.status = "completed"` | `status = "done"` | Direct substitution |
| `queries` parameter | `budget` / `inference_budget` | Direct rename |
| `inference_queries` counter | `inference_used` | Direct rename |
| `strategies[0]` | `strategy` string passed to library | First element only |
| `transform_priority` / `tpe_narrowing` / `failures_over_inference` | computed from `hunt/result.json` after terminal | Derived; empty arrays while running |
| `logs` | progress events from SQLite with timestamps | Stored in SQLite |

### AI library integration and `trusted_local` flag

`trusted_local` is a parameter accepted by `ConfigurableOnnxClassifier.__init__`. Its semantics are:

- **`trusted_local=False`** causes `ConfigurableOnnxClassifier` to raise `ValueError("Custom ONNX requires operator-reviewed trusted_local=True; public upload is unsupported")` immediately, before any file is read or any validation is attempted. The bundle is never loaded. This is not a security layer; it is a guard against accidental use of unreviewed models.
- **`trusted_local=True`** allows the loader to proceed and runs the **full validation stack** in sequence: SHA256 verification of `model.onnx` against the manifest, manifest parse and schema validation, `validate_self_contained_graph` (protobuf traversal, external-data check, custom-domain op check, `onnx.checker`), ONNX Runtime session creation with shape/dtype checks. No validation step is skipped when `trusted_local=True`.

The backend passes `trusted_local=True` in exactly two situations:

1. **Smoke inference subprocess** — when validating a newly uploaded bundle inside the isolated `multiprocessing.get_context("spawn").Process`. The subprocess itself is the trust boundary; it runs the full validation stack and its outcome determines whether the bundle is stored as `validated` or `rejected`.
2. **Hunt execution for `validated` models** — when running `run_classification` for a model whose registry status is `validated` (i.e., smoke inference already passed).

Models with status `rejected` or any unknown status are **never loaded**. Hunt requests that reference a non-`validated`, non-demo model are rejected at the registry-lookup step with HTTP 422, before any call to `load_classifier` or `ConfigurableOnnxClassifier`.

Demo models bypass `ConfigurableOnnxClassifier` entirely. `load_classifier` dispatches them to the legacy `OnnxClassifier` class (which does not accept a `trusted_local` parameter), so the flag is not passed for demo models.

---

## Data Models

### SQLite schema

```sql
CREATE TABLE IF NOT EXISTS jobs (
    job_id          TEXT PRIMARY KEY,
    model_id        TEXT NOT NULL,
    dataset_id      TEXT NOT NULL,
    strategy        TEXT NOT NULL,
    budget          INTEGER NOT NULL,
    seed            INTEGER NOT NULL,
    transforms      TEXT NOT NULL,     -- JSON array
    timeout_s       INTEGER NOT NULL,
    status          TEXT NOT NULL DEFAULT 'queued',
    cancel_requested INTEGER NOT NULL DEFAULT 0,
    attempt_dir     TEXT,
    baseline_ready  INTEGER NOT NULL DEFAULT 0,
    error_message   TEXT,              -- populated on failure/timeout/crash/restart; NULL on success
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_progress (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id          TEXT NOT NULL REFERENCES jobs(job_id),
    phase           TEXT NOT NULL,
    completed       INTEGER NOT NULL,
    total           INTEGER NOT NULL,
    unit            TEXT NOT NULL,
    recorded_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_registry (
    model_id        TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    architecture    TEXT NOT NULL,
    task            TEXT NOT NULL,
    class_count     INTEGER NOT NULL,
    size_mb         REAL NOT NULL,
    approved        INTEGER NOT NULL DEFAULT 0,
    source          TEXT NOT NULL,     -- 'demo' | 'user'
    description     TEXT NOT NULL DEFAULT '',
    validation      TEXT,              -- rejection reason or NULL
    artifact_dir    TEXT NOT NULL,
    class_names     TEXT NOT NULL,     -- JSON array
    model_sha256    TEXT NOT NULL,
    deleted         INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dataset_registry (
    dataset_id      TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    format          TEXT NOT NULL DEFAULT 'imagenette-labelled',
    image_count     INTEGER NOT NULL,
    class_count     INTEGER NOT NULL,
    classes         TEXT NOT NULL,     -- JSON array of class names
    distribution    TEXT NOT NULL,     -- JSON object {class_name: count}
    preview_images  TEXT NOT NULL DEFAULT '[]',
    source          TEXT NOT NULL,     -- 'demo' | 'user'
    validation_issues TEXT NOT NULL DEFAULT '[]',
    dataset_dir     TEXT NOT NULL,
    labels_csv      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS asset_map (
    asset_id        TEXT PRIMARY KEY,
    job_id          TEXT NOT NULL REFERENCES jobs(job_id),
    relative_path   TEXT NOT NULL     -- relative to attempt_dir; never an absolute path
);

CREATE TABLE IF NOT EXISTS review_records (
    review_id       TEXT PRIMARY KEY,
    job_id          TEXT NOT NULL,
    failure_id      TEXT NOT NULL,
    decision        TEXT NOT NULL,    -- 'preserved' | 'not_preserved' | 'uncertain'
    model_sha256    TEXT NOT NULL,    -- recomputed server-side
    source_pixel_hash TEXT NOT NULL,  -- recomputed server-side
    transformed_pixel_hash TEXT NOT NULL,  -- recomputed server-side
    reviewer_name   TEXT,
    reviewed_at     TEXT NOT NULL
    -- No UNIQUE constraint: every submitted review is stored as a history entry
);
```

### Pydantic response models (`api/schemas.py`)

```python
class HealthData(BaseModel):
    status: str
    service: str
    onnx_runtime: str
    queue: str
    ram: str
    cpu: str
    version: str

class ModelRecord(BaseModel):
    id: str
    name: str
    architecture: str
    task: str
    class_count: int
    size_mb: float
    approved: bool
    source: str           # 'demo' | 'user'
    description: str
    validation: str | None  # rejection reason

class DatasetRecord(BaseModel):
    id: str
    name: str
    format: str
    image_count: int
    class_count: int
    classes: list[str]
    distribution: dict[str, int]
    preview_images: list[str]
    source: str
    validation_issues: list[str]
    updated_at: str

class HuntRun(BaseModel):
    run_id: str
    status: str                    # HuntStatus enum value
    progress: float | None
    inference_used: int
    inference_budget: int
    elapsed_s: float
    model_id: str
    dataset_id: str
    strategies: list[str]
    transforms: list[str]
    logs: list[dict]               # [{phase, completed, total, unit, recorded_at}]
    failures_over_inference: list[int]    # empty while running
    transform_priority: list[dict]        # [{transform, priority}]
    tpe_narrowing: list[dict]             # [{step, strength}]
    new_failures: list[HuntFailurePreview] | None
    error_message: str | None = None      # populated on failure/timeout/crash/restart; null on success

class HuntFailurePreview(BaseModel):
    failure_id: str
    source_image_id: str
    failure_status: str
    action: str
    severity: float
    asset_url_original: str
    asset_url_transformed: str

class HuntResults(BaseModel):
    run_id: str
    statuses: dict[str, int]      # {failure_status: count}
    failures: list[HuntFailurePreview]

class HuntCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_id: str
    dataset_id: str
    strategies: list[str]         # exactly one element
    transforms: list[str]         # [] means all four; only [] or full set accepted
    budget: int = Field(ge=0, le=30)
    seed: int = Field(ge=0, le=2**32 - 1)
    timeout_s: int = Field(default=600, ge=1)

class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["preserved", "not_preserved", "uncertain"]
    reviewer_name: str | None = None
```

### HuntStatus values

`queued`, `running`, `done`, `failed`, `cancelled`, `timeout`

### Field derivation from `hunt/result.json`

After a job reaches a terminal state and `hunt/result.json` is available, the backend computes the deferred `HuntRun` fields as follows. Each trial record in `result.json` has `query_index` (int), `action` (str), `severity` (float), and `failure_status` (str).

```python
# failures_over_inference: cumulative count of candidate+confirmed_failure trials, by query_index ascending
sorted_trials = sorted(trials, key=lambda t: t["query_index"])
count = 0
failures_over_inference = []
for trial in sorted_trials:
    if trial["failure_status"] in ("candidate", "confirmed_failure"):
        count += 1
    failures_over_inference.append(count)

# tpe_narrowing: [{step, strength}] in query_index ascending order, one per trial
tpe_narrowing = [{"step": t["query_index"], "strength": t["severity"]} for t in sorted_trials]

# transform_priority: [{transform, priority}] — selection frequency per distinct action
from collections import Counter
total = len(sorted_trials)
counts = Counter(t["action"] for t in sorted_trials)
transform_priority = [
    {"transform": action, "priority": cnt / total}
    for action, cnt in counts.items()
]

# logs: persisted progress events from SQLite with timestamps
logs = get_progress_events(job_id)   # [{phase, completed, total, unit, recorded_at}]
```

These derivation rules are the exact computation; no other formula or proxy value is used.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Cancel-requested jobs never transition to `done`

*For any* job where `cancel_requested` has been set to `true`, the job's terminal status SHALL be `cancelled` or `failed` — never `done`. This is enforced by the double-write logic in `transition_job` for the `done` path: the SQL `UPDATE jobs SET status = 'done' WHERE job_id = :id AND status IN ('queued', 'running') AND cancel_requested = 0` atomically prevents the `done` write when cancellation is set, and the immediate fallback `UPDATE jobs SET status = 'cancelled' WHERE job_id = :id AND status IN ('queued', 'running')` ensures the job reaches `cancelled` instead. This holds regardless of timing between the cancellation write and the worker's final-state write.

**Validates: Requirements 7.4, 11.1**

### Property 2: Terminal-state transitions are idempotent (first writer wins)

*For any* job in state `queued` or `running`, if two concurrent writers each attempt a conditional `UPDATE jobs SET status = :new_status WHERE job_id = :id AND status IN ('queued', 'running')`, exactly one write succeeds (non-zero rows updated) and the other is a no-op. Applying the same terminal transition twice leaves the job status unchanged after the first write.

**Validates: Requirements 5.9, 7.4, 11.1**

### Property 3: Deterministic hunt outputs for identical inputs

*For any* two hunt jobs submitted with the same `model_id`, `dataset_id`, `strategy`, `budget`, and `seed`, where the model artifact SHA256 and dataset contents have not changed, the trial list SHALL be identical in content and order.

**Validates: Requirements 11.2**

### Property 4: Registry-only ID resolution (no path injection)

*For any* client-supplied `model_id`, `dataset_id`, or `asset_id`, the server SHALL resolve it exclusively through the registry or asset map — never by interpolating the client value into a filesystem path. No client input can reference a file outside the registered directories or the job's attempt directory.

**Validates: Requirements 10.3, 10.4, 11.3**

### Property 5: Server-side validity — no client bypass to `confirmed_failure`

*For any* trial, the `failure_status` SHALL reach `confirmed_failure` only when the server-side review function has set `validity.status == "verified"`, bound to the recomputed model SHA256, source image pixel hash, and transformed image pixel hash. No client-supplied boolean or flag can produce this transition.

**Validates: Requirements 10.5, 11.4, 13.3**

### Property 6: `baseline_incorrect` isolation

*For any* baseline evaluation, images where the model's clean prediction does not match the ground truth SHALL appear only in the `baseline_incorrect` count and SHALL NOT appear in the hunt schedule, in `confirmed_failure_rate`, or in any hunt failure count.

**Validates: Requirements 9.6, 11.5**

### Property 7: Rejected and unknown models are blocked before the loader

*For any* hunt request referencing a model whose registry status is `rejected` or unknown, the backend SHALL return HTTP 422 at the registry-lookup step and SHALL NOT call `load_classifier` or `ConfigurableOnnxClassifier`. When a call to `ConfigurableOnnxClassifier` does occur, `trusted_local=True` is passed only for models with status `validated` (hunt execution) or during the smoke-inference subprocess (bundle validation). Demo models bypass `ConfigurableOnnxClassifier` entirely via the legacy `OnnxClassifier` path and do not use the `trusted_local` parameter.

**Validates: Requirements 10.3, 15.5, 15.7, 15.11**

---

## Error Handling

### HTTP error conventions

| Condition | Status | Body |
|-----------|--------|------|
| Resource not found (job, model, dataset, asset) | 404 | `{"detail": "<readable message>"}` |
| Validation failure (bad field, unknown model/dataset, invalid transforms array) | 422 | `{"detail": [{"loc": ..., "msg": ...}]}` |
| Conflict (cancel on terminal job, review on non-candidate) | 409 | `{"detail": "<readable message>"}` |
| Missing or invalid `ADMIN_TOKEN` | 403 | `{"detail": "Forbidden"}` |
| Upload size or structure violation | 422 | `{"detail": "<readable message>"}` |
| Asset outside attempt directory | 403 | `{"detail": "Forbidden"}` |
| Job not yet in terminal state (export, results) | 202 | `{"status": "not_ready"}` |

**Invariant:** The server NEVER returns a stack trace or internal filesystem path in an HTTP response body. All full error details are logged server-side only. FastAPI's default exception handlers are overridden to strip paths from 500 responses.

### Worker error handling

| Scenario | Action |
|----------|--------|
| `EvaluationCancelled` raised | `transition_job(job_id, "cancelled")`; store `phase` and `inference_queries` |
| `run_classification` returns `report["status"] == "cancelled"` | Attempt `done` write (blocked by `cancel_requested = 0` guard); fall through to `transition_job(job_id, "cancelled")` with partial counters |
| `run_classification` returns `report["status"] == "completed"` | `transition_job(job_id, "done")` via double-write logic (guard: `cancel_requested = 0`); if `cancel_requested = 1` falls through to `cancelled` |
| Any unhandled exception | `transition_job(job_id, "failed")`; log full traceback server-side |
| Wall-clock timeout fires | `transition_job(job_id, "timeout")` via timeout thread; terminate child only if UPDATE succeeded |
| Child process exits with non-zero exit code and no terminal written | Monitor (after `join()`) calls `transition_job(job_id, "failed")` with exit-code reason |

### Upload safety errors

- File size exceeds limit → reject before writing any bytes, return 422.
- ZIP contains path traversal, absolute path, or symlink entry → reject entire archive, return 422.
- ZIP exceeds file count or unpacked size limits → reject before moving to working directory, return 422.
- Disallowed file extension (`.pt`, `.pth`, `.pkl`, `.keras`, `.py`) detected at content-type or extension level → reject before disk write, return 422.
- Graph validation or op-allowlist check fails → model stored as `rejected`; return 201 with `approved: false` and rejection reason.
- Smoke inference subprocess times out → model stored as `rejected` with timeout message; return 201 with `approved: false`.

### Startup sequence and recovery

On application startup (FastAPI lifespan event), before the dispatcher thread starts and before any requests are accepted, the backend performs the following recovery steps:

1. Apply SQLite schema migrations (create tables if not exists).
2. Seed the model and dataset registries from env-specified artifact directories.
3. Query all jobs with `status IN ('queued', 'running')`.
4. For each such job, write `status = 'failed'` and set `error_message = "Server restarted; job did not complete"` using a direct UPDATE (no `status IN (...)` guard is needed here because this runs before any worker threads start).
5. Log each recovered job ID at WARNING level.

This ensures no job is permanently stuck in `queued` or `running` after a server restart or crash.

### Startup errors

- `MIRAGEHUNTER_ARTIFACT_DIR` not set or artifact SHA256 mismatch → log error and start without demo model; API continues but `GET /api/models` returns empty array.
- `MIRAGEHUNTER_DATASET_DIR` not set → same treatment; dataset registry seeded empty.
- SQLite schema migration failure → raise at startup and prevent the app from serving requests.

---

## Testing Strategy

### Unit tests (`backend/tests/`)

Every route must have pytest tests using `fastapi.testclient.TestClient`. Tests that need async behaviour use `httpx.AsyncClient`.

**Coverage targets by tier:**

**P1 routes:** `GET /health`, `GET /api/models`, `GET /api/datasets`, `POST /api/hunts` (happy path, 422 for bad model/dataset/transforms, 422 for unknown fields), `GET /api/hunts/{id}` (queued/running/done/404), `POST /api/hunts/{id}/cancel` (happy path, 409 on terminal, 404 on unknown), `GET /api/hunts/{id}/baseline` (ready/not_ready/404), `GET /api/hunts/{id}/results` (ready/not_ready), `GET /api/hunts/{id}/trials` (pagination, filter by status).

**P2 routes:** `GET /api/hunts/{id}/assets/{asset_id}` (happy path, 403 for path outside attempt_dir, 404), `POST /api/hunts/{id}/failures/{fid}/review` (preserved→confirmed, not_preserved, 409 on non-candidate, 404), `GET /api/hunts/{id}/export` (terminal/not_ready/404, ZIP contains required files, no path traversal).

**P3 routes:** `POST /api/models` (upload ONNX, ZIP extraction traversal rejection, size limit, smoke inference success/timeout, `approved` field mapping), `POST /api/datasets` (happy path, bad CSV, symlink rejection, size limit), `POST /api/regressions/run` (hash match/mismatch/404).

**P4:** Dockerfile build smoke test (verify package imports cleanly).

### Property-based tests with Hypothesis

The tech steering explicitly calls for Hypothesis for job state-transition invariants and transform invariants. The following property tests map directly to the correctness properties above.

**Property test 1: Cancel-requested jobs never reach `done`**

```python
# Feature: hunt-api, Property 1: Cancel-requested jobs never transition to done
@given(
    cancel_before_terminal=st.booleans(),
    terminal_writer=st.sampled_from(["done", "cancelled", "failed"])
)
def test_cancel_requested_never_done(db, cancel_before_terminal, terminal_writer):
    job_id = create_queued_job(db)
    db.transition_job(job_id, "running")
    if cancel_before_terminal:
        db.set_cancel_requested(job_id)
    # Simulate worker writing terminal state using double-write logic
    db.transition_job(job_id, terminal_writer)
    final = db.get_job(job_id)["status"]
    if db.is_cancel_requested(job_id):
        assert final != "done", "cancel_requested must prevent done"
```

**Property test 2: Terminal transitions are idempotent**

```python
# Feature: hunt-api, Property 2: Terminal-state transitions are idempotent
@given(
    statuses=st.lists(
        st.sampled_from(["done", "cancelled", "failed", "timeout"]),
        min_size=2, max_size=5
    )
)
def test_terminal_transition_idempotent(db, statuses):
    job_id = create_queued_job(db)
    db.transition_job(job_id, "running")
    first_success = db.transition_job(job_id, statuses[0])
    assert first_success is True
    for subsequent in statuses[1:]:
        result = db.transition_job(job_id, subsequent)
        assert result is False, "Second terminal write must be a no-op"
    assert db.get_job(job_id)["status"] == statuses[0]
```

**Property test 3: Registry lookup never produces a filesystem path from client input**

```python
# Feature: hunt-api, Property 4: Registry-only ID resolution
@given(client_id=st.text(min_size=1, max_size=200))
def test_registry_lookup_no_path_injection(registry, client_id):
    result = registry.get(client_id)
    if result is None:
        return   # Unknown ID → rejected; no path constructed
    # If found, the artifact_dir must be in the allowlisted set
    assert result.artifact_dir in registry.allowlisted_dirs()
```

**Property test 4: `failures_over_inference` derivation is monotonically non-decreasing**

```python
# Feature: hunt-api, Property 1 (derived field): failures_over_inference is non-decreasing
@given(trials=st.lists(
    st.fixed_dictionaries({
        "query_index": st.integers(min_value=0, max_value=1000),
        "action": st.sampled_from(["brightness", "blur", "noise", "jpeg"]),
        "severity": st.floats(min_value=0.0, max_value=1.0, allow_nan=False),
        "failure_status": st.sampled_from(
            ["candidate", "confirmed_failure", "not_failed", "invalid", "baseline_incorrect"]
        ),
    }),
    min_size=0, max_size=200
))
def test_failures_over_inference_monotone(trials):
    result = compute_failures_over_inference(trials)
    for i in range(1, len(result)):
        assert result[i] >= result[i - 1], "failures_over_inference must be non-decreasing"
```

**Property test 5: `transform_priority` frequencies sum to 1.0**

```python
# Feature: hunt-api, Property (derived field): transform_priority frequencies sum to 1
@given(trials=st.lists(
    st.fixed_dictionaries({
        "query_index": st.integers(min_value=0),
        "action": st.sampled_from(["brightness", "blur", "noise", "jpeg"]),
        "severity": st.floats(min_value=0.0, max_value=1.0, allow_nan=False),
        "failure_status": st.sampled_from(["not_failed", "candidate"]),
    }),
    min_size=1, max_size=500
))
def test_transform_priority_sums_to_one(trials):
    result = compute_transform_priority(trials)
    total = sum(item["priority"] for item in result)
    assert abs(total - 1.0) < 1e-6
```

Each property test runs a minimum of 100 iterations (Hypothesis default `max_examples=100`). Tests are tagged with `# Feature: hunt-api, Property N: <property_text>` as inline comments.

### Integration tests

- Full job lifecycle: `POST /api/hunts` → poll `GET /api/hunts/{id}` until terminal → `GET /api/hunts/{id}/results`. Uses a fixture that stubs `run_classification` to return a known report immediately.
- Cancel race: start a job, immediately cancel, verify terminal state is `cancelled` not `done`.
- Asset serving: register a mock attempt directory with known files; verify assets are served and paths outside the directory return 403.
- Export ZIP: verify the archive contains `report.json`, trial CSV, and `test_regression.py`; verify no entry has path traversal.
- Review endpoint: create a mock `candidate` trial; `POST /review` with `preserved`; verify `effective_failure_status` returns `confirmed_failure`; a second `POST /review` for the same trial appends a new history row (no 409 — uniqueness constraint removed); submitting review on a non-candidate trial (e.g., `not_failed`) returns 409.
- Upload rejection: send `.pt` file → 422 before disk write; ZIP with `../evil` entry → 422; oversized ZIP → 422.

### Test configuration

- All backend tests live in `backend/tests/`.
- `conftest.py` provides a `TestClient` fixture (sync) and an `httpx.AsyncClient` fixture (async).
- A `tmp_sqlite` fixture creates an in-memory SQLite database per test.
- A `stub_run_classification` fixture patches `api.worker.run_classification` with a fast synchronous stub.
- Tests must not write to `/data/runs/` on the host; all file operations use `tmp_path` from pytest.
