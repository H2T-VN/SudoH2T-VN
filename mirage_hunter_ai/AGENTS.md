# H2T-MirageHunter agent guide

## Stack

- `frontend_new/`: React 19 + TypeScript + Vite 8, React Router 7, native fetch.
- `backend/`: Python 3.12, FastAPI, Uvicorn, package name `api`; imports ai-service
  in-process (no HTTP call to it); SQLite job store.
- `ai-service/`: AI library, package name `app`; ONNX Runtime CPU, NumPy, Optuna,
  Pillow. Installed as an editable dependency of the backend.
- `backend-service/` and MySQL: **deprecated**; do not extend.

Full stack and structure details are in `.kiro/steering/`.

## Build and check commands

```bash
# Docker stack
cp .env.example .env
docker compose up --build

# Frontend (Node 20+)
cd frontend_new
npm install
npm run lint
npm run build

# Backend (Python 3.12)
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e "../ai-service[dev]" -e ".[dev]"
python -m pytest

# AI service (Python 3.11+)
cd ai-service
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
python -m pytest
uvicorn app.main:app --reload --port 8000
```

## Rules

- Do not invent AI inference, accuracy, benchmark, or model results; use
  `NOT_MEASURED` for any value not yet obtained from a real run.
- Never call ai-service or any database directly from the browser; go through
  the backend API.
- Keep `.kiro/` and dependency lockfiles tracked in git.
- Do not add a license until the project owners choose one.
- Treat existing user changes as protected; inspect before editing overlapping files.
