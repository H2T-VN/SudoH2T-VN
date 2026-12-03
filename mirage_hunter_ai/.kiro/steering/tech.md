---
inclusion: always
---

# MirageHunter — Tech Stack

## Frontend

React 19, TypeScript (~6.0), Vite 8. Routing via React Router 7
(`react-router-dom`). HTTP calls use the native `fetch` API — no Axios.
Source lives in `frontend_new/src/`. The API base URL is configured via the
`VITE_API_URL` environment variable; `VITE_USE_MOCK=true` activates local mock
mode without a running backend.

Versions confirmed from `frontend_new/package.json` on branch `origin/FE`:
React 19.3, React Router DOM 7.18, Vite 8.3, TypeScript 6.0.

## Backend

Python 3.12, FastAPI, Uvicorn. Source lives in `backend/` with package name
`api`. Do not use the name `app` — that package name belongs to the ai-service.

The backend imports the ai-service as an editable dependency and calls
`run_classification` in-process inside a worker thread, outside the async event
loop. It does not make HTTP calls to the ai-service. Job state is stored in
SQLite. There is no Spring Boot and no MySQL in this service.

## AI library

Source in `ai-service/app/`. Key runtime dependencies (from `pyproject.toml`):
NumPy ≥1.26, Pillow ≥10.4, Optuna ≥4.2 (TPE strategy), ONNX Runtime ≥1.20
(CPU only). The LinUCB strategy is implemented in pure NumPy. No PyTorch,
Ultralytics, or other training-time libraries are present in the deployed image.

## Training and benchmarking

Heavy training, ONNX export, and benchmark runs happen on Kaggle only, using
PyTorch. These dependencies never appear in the deployed Docker image.

## Tests

pytest for unit and integration tests. Hypothesis for property-based tests
(job state transitions, transform invariants).

## Deployment

Docker Compose for local development. Production target is Render or a similar
container host. The ai-service is not deployed as a separate HTTP service;
it is a library bundled with the backend image.
