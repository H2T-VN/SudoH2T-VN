---
inclusion: fileMatch
fileMatchPattern: "backend/**"
---

# MirageHunter — Backend Guidelines

Full route and integration contracts are in

#[[file:docs/ai/fe-be-integration.md]]

#[[file:docs/ai/backend-contract.md]]

## Route table

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/health` | Liveness check |
| `GET` | `/api/models` | List models available for selection, with status |
| `POST` | `/api/models` | Upload and validate a new ONNX bundle (open to users) |
| `GET` | `/api/datasets` | List datasets; accepts `?model_id=` to filter compatible ones |
| `POST` | `/api/datasets` | Register a new dataset |
| `POST` | `/api/hunts` | Create job → `202 Accepted` + `job_id`; never blocks on inference |
| `GET` | `/api/hunts/{id}` | Job state, phase, phase counters, `cancel_requested`, error |
| `POST` | `/api/hunts/{id}/cancel` | Record cancellation request; worker confirms terminal state |
| `GET` | `/api/hunts/{id}/baseline` | Baseline metrics once available |
| `GET` | `/api/hunts/{id}/results` | Hunt summary once completed or cancelled |
| `GET` | `/api/hunts/{id}/trials` | Paginated trials; supports `?offset=&limit=&status=` |
| `GET` | `/api/hunts/{id}/assets/{asset_id}` | Serve artifact files after ownership check |
| `POST` | `/api/hunts/{id}/failures/{failure_id}/review` | Promote candidate to confirmed (server-side only) |
| `GET` | `/api/hunts/{id}/export` | Download report JSON, trial CSV, failure images, pytest file |
| `POST` | `/api/regressions/run` | Re-run a saved regression test against the same model hash |

## Model upload and validation

`POST /api/models` is open to users — no authentication required. The backend:

1. Accepts ONNX bundles only (see Upload safety below).
2. Validates bundle structure, declared ops, and file size.
3. Runs a smoke inference in an isolated subprocess with a hard timeout.

Bundles that pass all checks are stored as `validated` and are immediately
usable in hunts; all subsequent inference for them also runs in the subprocess.
Bundles that fail are stored as `rejected` with a user-readable reason returned
in the response.

Demo models ship pre-registered as `approved`. Optional operator actions
(disable/delete) require an `ADMIN_TOKEN` read from the environment, not from
the request.

## Async job pattern

`POST /api/hunts` stores the job as `queued` and returns `202` with `job_id`
immediately. Inference runs in a worker thread outside the async event loop.
State transitions: `queued → running → completed | cancelled | failed`.

Enforce a maximum concurrency limit on running workers. Apply a per-job
wall-clock timeout; if a worker exceeds it, mark the job `failed` and log the
timeout.

A job in state `cancelled` must never be overwritten as `completed`. The worker
must check for `cancel_requested` before writing a terminal state and honour
the cancellation if it arrives during the final write.

On a worker restart, create a new attempt directory
(e.g. `/data/runs/{job_id}/{attempt_id}`). Never resume an existing hunt output
directory; the AI library does not support in-place resumption.

## Upload safety

- Accept ONNX bundles only. Reject `.pt`, `.pth`, `.pkl`, `.keras`, and Python
  source files at the content-type and extension level before writing to disk.
- Enforce file size limits before writing to disk.
- For ZIP uploads: extract to a staging directory; reject any entry with path
  traversal (`..`), absolute paths, or symlinks; enforce a maximum file count
  and total unpacked size before moving to the working directory.
- After extraction, run the AI loader's graph validation and op allowlist checks.
- Run all inference for user-uploaded models in an isolated subprocess with a
  hard timeout.

## Security constraints

- Never accept a filesystem path from a client. Clients send `model_id`,
  `dataset_id`, or `asset_id`; the server resolves these from its registry.
- Never accept a client-supplied `verified=true` or any boolean that bypasses
  server-side validity logic. Validity state must come from a trusted server-side
  function bound to the model hash, image hash, and transform parameters.
- Never return a stack trace or internal path in an error response. Return a
  user-readable message and log the full detail server-side.
- Restrict CORS to the configured frontend origin. Do not allow `*` in
  production.
- Never commit `.env` files or secrets to the repository.

## Tests

Every route must have pytest tests in `backend/tests/` using
`fastapi.testclient.TestClient`. Use `httpx.AsyncClient` where async behaviour
must be exercised. Use Hypothesis for property-based tests covering job
state-transition invariants (e.g. a cancelled job cannot transition to
completed).
