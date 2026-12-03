import importlib.metadata
import os

from fastapi import APIRouter, Request

from api import config
from api.schemas import HealthData

router = APIRouter(tags=["health"])


def _ram() -> str:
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
    except OSError:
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
