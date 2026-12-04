# Build from the folder that contains ai-service/ and backend/:
#   docker build -f backend/Dockerfile -t miragehunter .
FROM node:24-bookworm-slim AS frontend

WORKDIR /frontend
COPY frontend_new/package.json frontend_new/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend_new/ .
ENV VITE_USE_MOCK=false
RUN npm run build

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MIRAGEHUNTER_DATA_DIR=/data \
    MIRAGEHUNTER_ARTIFACT_DIR=/data/demo/model \
    MIRAGEHUNTER_DATASET_DIR=/data/demo/dataset \
    MIRAGEHUNTER_FRONTEND_DIR=/srv/frontend \
    MIRAGEHUNTER_PUBLIC_DEMO=1 \
    PORT=8000

WORKDIR /srv
COPY ai-service/pyproject.toml ai-service/pyproject.toml
COPY ai-service/app ai-service/app
COPY backend/pyproject.toml backend/pyproject.toml
COPY backend/api backend/api
COPY backend/scripts backend/scripts
COPY --from=frontend /frontend/dist /srv/frontend
RUN pip install --no-cache-dir ./ai-service ./backend

WORKDIR /srv/backend
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --retries=8 --start-period=30s \
  CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/health', timeout=3)"
CMD ["sh", "-c", "python scripts/fetch_demo_data.py && exec uvicorn api.main:app --host 0.0.0.0 --port ${PORT}"]
