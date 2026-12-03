# MirageHunter backend (`backend/`)

Python FastAPI service (package `api`) that runs MirageHunter hunts. It imports the AI library
(`ai-service`, package `app`) in-process and keeps jobs, registries and reviews in SQLite.
Spec: `.kiro/specs/hunt-api/` (requirements, design, tasks).

## Run locally (WSL / Linux)

Python 3.12 or 3.13 (ai-service requires `<3.14`).

```bash
cd backend
python3.13 -m venv .venv
.venv/bin/pip install -e "../ai-service[dev,custom]" -e ".[dev]"
export MIRAGEHUNTER_ARTIFACT_DIR=/path/to/demo-data/model      # see scripts/prepare_demo_data.md
export MIRAGEHUNTER_DATASET_DIR=/path/to/demo-data/dataset
export FRONTEND_ORIGIN=http://localhost:5173
.venv/bin/uvicorn api.main:app --reload --port 8000
```

Tip for WSL: a venv on `/mnt/d/...` is slow to import (about 9 s versus 1.4 s on the Linux filesystem).
Runtime data defaults to `backend/data/` (git-ignored); override with `MIRAGEHUNTER_DATA_DIR`.

## Tests

```bash
.venv/bin/python -m pytest                       # unit, route and Hypothesis property tests (fake runner)
MIRAGEHUNTER_REAL_ARTIFACT_DIR=/path/to/demo-data/model \
MIRAGEHUNTER_REAL_DATASET_DIR=/path/to/demo-data/dataset \
.venv/bin/python -m pytest tests/test_integration_real.py   # real ONNX end-to-end + determinism
```

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | status, onnx_runtime, queue (idle or running), ram, cpu, version |
| GET | `/api/models` | registry; demo model seeded from `MIRAGEHUNTER_ARTIFACT_DIR` |
| POST | `/api/models` | multipart `file` = ZIP with `model.onnx` + `model_manifest.json` (classification-onnx-v1). Validated in a spawned subprocess with a timeout; stored as `validated` or `rejected` (201 either way) |
| PATCH / DELETE | `/api/models/{id}/disable`, `/api/models/{id}` | operator only: `Authorization: Bearer $ADMIN_TOKEN` |
| GET | `/api/datasets[?model_id=]` | compatible = dataset labels are a subset of the model classes |
| POST | `/api/datasets` | multipart `file` = ZIP with `images/` + `labels.csv`; 422 lists `validation_issues` |
| GET | `/api/datasets/{id}/images/{n}` | preview images |
| POST | `/api/hunts` | `{model_id, dataset_id, strategies:[one of random,tpe,linucb,hybrid], transforms:[] or all 4, budget 0-30, seed, timeout_s}` → 202 + HuntRun (`job_id`) |
| GET | `/api/hunts`, `/api/hunts/{id}` | HuntRun; live `phase`, `progress`, `logs`; derived charts after the job ends |
| POST | `/api/hunts/{id}/cancel` | 202; 409 if already finished |
| GET | `/api/hunts/{id}/baseline` | clean metrics; 202 `not_ready` until the baseline pass ends |
| GET | `/api/hunts/{id}/results` | counts by failure status + candidate/confirmed previews with image URLs |
| GET | `/api/hunts/{id}/trials?offset&limit&status` | paginated (limit ≤ 100), `X-Total-Count` header |
| GET | `/api/hunts/{id}/assets/{asset_id}` | evidence PNGs (opaque ids, scoped to the job folder) |
| POST | `/api/hunts/{id}/failures/{trial_id}/review` | `{decision: preserved / not_preserved / uncertain, reviewer_name?}`; hashes recomputed server-side; `preserved` promotes candidate → confirmed_failure |
| GET | `/api/hunts/{id}/export` | ZIP: report.json, baseline.json, trials.csv, reviews.json, failure cases, `test_regression.py` |

## How a hunt runs

`POST /api/hunts` only inserts a `queued` row. A dispatcher thread starts jobs while
`running < MAX_CONCURRENT_JOBS` (default 1). Each job runs `run_classification` in a
`multiprocessing.get_context("spawn")` child; a monitor thread stores progress events and catches
crashes (non-zero exit code → `failed`); a timeout thread marks `timeout` and terminates the child.
Every terminal write is one conditional UPDATE (`WHERE status IN ('queued','running')`); `done` also
requires `cancel_requested = 0`, so a cancel can never end as `done`. On restart, unfinished jobs are
marked `failed` ("Server restarted; job did not complete").

## Deploy (Docker / Render)

```bash
# from the folder containing ai-service/ and backend/
docker build -f backend/Dockerfile -t miragehunter-backend .
docker run -p 8000:8000 -v "$PWD/../demo-data:/data/demo:ro" miragehunter-backend
```

`docker compose up --build` starts the backend (and the frontend service). On Render use
`render.yaml` (Docker runtime, health check `/health`) and set the `DEMO_*_URL/SHA256` variables.

Memory: peak RSS measured locally (WSL2, Python 3.13, one 30-query hunt on the 92-image demo dataset)
was **181 MiB** for the server plus worker process. Not yet measured inside Docker or on Render.
