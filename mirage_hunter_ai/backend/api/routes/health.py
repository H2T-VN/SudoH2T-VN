import importlib.metadata
import os
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

from api import config
from api.schemas import HealthData

router = APIRouter(tags=["health"])


def _cgroup_memory() -> tuple[float, float] | None:
    """Container limit/usage (cgroup v2) so the value reflects the instance, not the host machine."""
    try:
        limit = Path("/sys/fs/cgroup/memory.max").read_text().strip()
        used = int(Path("/sys/fs/cgroup/memory.current").read_text().strip())
        if limit == "max":
            return None
        return used / 1024**2, int(limit) / 1024**2
    except (OSError, ValueError):
        return None


def _ram() -> str:
    container = _cgroup_memory()
    if container:
        used, limit = container
        return f"{used:.0f} / {limit:.0f} MB used"
    try:
        info = {}
        with open("/proc/meminfo", encoding="utf-8") as stream:
            for line in stream:
                key, value = line.split(":", 1)
                info[key] = int(value.split()[0])
        total, available = info["MemTotal"] / 1024**2, info["MemAvailable"] / 1024**2
        return f"{total - available:.1f} / {total:.1f} GB used"
    except (OSError, KeyError, ValueError):
        return "unknown"


def _cpu() -> str:
    try:
        load = os.getloadavg()[0]
        return f"{os.cpu_count()} cores, load {load:.2f}"
    except (AttributeError, OSError):
        return f"{os.cpu_count()} cores"


@router.get("/health", response_model=HealthData)
def health(request: Request) -> HealthData:
    try:
        ort = importlib.metadata.version("onnxruntime")
    except importlib.metadata.PackageNotFoundError:
        ort = "not_installed"
    dispatcher = getattr(request.app.state, "dispatcher", None)
    busy = dispatcher is not None and dispatcher.active_count() > 0
    return HealthData(status="ok", service="miragehunter-backend", onnx_runtime=ort,
                      queue="running" if busy else "idle", ram=_ram(), cpu=_cpu(), version=config.VERSION)


@router.get("/", include_in_schema=False)
def root():
    frontend = os.environ.get("MIRAGEHUNTER_FRONTEND_DIR")
    if frontend and (index := Path(frontend) / "index.html").is_file():
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return {"service": "miragehunter-backend", "version": config.VERSION, "health": "/health", "docs": "/docs"}
