---
inclusion: always
---

# MirageHunter — Repository Layout

```
mirage_hunter_ai/
├── frontend_new/        React 19 + TypeScript + Vite SPA (branch origin/FE).
│   └── src/             All UI source: components, pages, hooks, API client.
│
├── backend/             Python 3.12 FastAPI service, package name `api`.
│   ├── api/             Route handlers, job store (SQLite), registry, worker.
│   └── tests/           pytest + Hypothesis tests for every route.
│
├── ai-service/          AI library, package name `app`. Bundled with backend.
│   ├── app/             OnnxClassifier, Hunter, run_classification, contracts.
│   ├── tools/           export_schemas.py and other dev utilities.
│   └── tests/           166+ unit and integration tests (all locally executable).
│
├── experiments/         Kaggle training and benchmark scripts only.
│   ├── scripts/         Python scripts; require_kaggle() enforced.
│   ├── kaggle/          Notebook configs and kernel metadata.
│   └── requirements-kaggle.txt
│
├── docs/                Design docs, integration contracts, schemas, samples.
│   └── ai/              AI-specific contracts and integration guides.
│       ├── fe-be-integration.md   Full FE/BE contract and route proposals.
│       └── backend-contract.md   AI library integration contract for the backend.
│
├── .kiro/               Kiro config: steering, specs, hooks.
│   └── steering/        These steering documents.
│
├── docker-compose.yml   Local dev stack: frontend_new + backend (ai-service is
│                        bundled as a library inside the backend image, not a
│                        separate service).
└── AGENTS.md            Agent guide: stack, build commands, rules.
```

## Folder ownership rules

- **`frontend_new/`** owns all UI code. Do not add backend logic here.
- **`backend/`** owns HTTP routes, job queue, registries, SQLite schema, CORS,
  upload handling, and artifact serving. It calls `ai-service` as a library —
  never over HTTP.
- **`ai-service/`** owns inference, transformation, hunt strategies, and
  evaluation. It must not import from `fastapi`, `sqlalchemy`, or any web
  framework.
- **`experiments/`** owns Kaggle-only training and benchmarking. Code here may
  use PyTorch; it must call `require_kaggle()` and must never be imported by
  `backend/` or `ai-service/` in production paths.
- **`docs/`** owns design documents and contracts. Generated schemas go to
  `docs/schemas/` via `ai-service/tools/export_schemas.py`.

## Deprecated: backend-service/

`backend-service/` is a Spring Boot + MySQL scaffold from the original monorepo.
It is no longer the active backend. Do not add new features, routes, or
migrations to it. The active backend is `backend/` (Python/FastAPI).

## Runtime data

Dataset images, model weights, ONNX artifacts, hunt output directories, and
uploaded files must not be committed to the repository. Reference artifacts by
SHA256 and document fetch instructions.

## Submission note

Before submission, the repository root will be moved. Keep all paths relative so
they remain valid after the move.
