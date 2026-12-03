"""Pydantic shapes. Response models follow frontend_new/src/features/dashboard/services/types.ts;
fields added by the backend spec (asset URLs, error_message, job_id) are a superset of those types."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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
    class_count: int | None
    size_mb: float | None
    approved: bool
    source: Literal["demo", "user"]
    description: str
    validation: str | None = None
    status: str


class DistributionItem(BaseModel):
    label: str
    count: int


class DatasetRecord(BaseModel):
    id: str
    name: str
    format: str
    image_count: int | None
    class_count: int | None
    classes: list[str]
    distribution: list[DistributionItem]
    preview_images: list[str]
    source: Literal["demo", "user"]
    validation_issues: list[str]
    updated_at: str | None = None


class HuntFailurePreview(BaseModel):
    # Fields required by the spec
    failure_id: str
    source_image_id: str
    failure_status: str
    action: str
    severity: float
    asset_url_original: str | None
    asset_url_transformed: str | None
    # Fields expected by the current frontend type
    id: str
    label: str
    transform: str
    thumbnail: str | None
    state: str
    ground_truth: str | None = None
    original_pred: str | None = None
    transformed_pred: str | None = None
    transformed_conf: float | None = None


class HuntLogEntry(BaseModel):
    timestamp: str
    message: str
    level: Literal["info", "warning", "error"] = "info"
    phase: str
    completed: int
    total: int
    unit: str


class HuntRun(BaseModel):
    job_id: str
    run_id: str
    status: Literal["queued", "running", "done", "failed", "cancelled", "timeout"]
    progress: float | None
    phase: str | None
    inference_used: int | None
    inference_budget: int | None
    elapsed_s: float | None
    model_id: str
    dataset_id: str
    strategies: list[str]
    transforms: list[str]
    seed: int
    timeout_s: int
    logs: list[HuntLogEntry]
    failures_over_inference: list[int]
    transform_priority: list[dict]
    tpe_narrowing: list[dict]
    new_failures: list[HuntFailurePreview] | None
    baseline_ready: bool
    error_message: str | None = None
    created_at: str


class HuntResults(BaseModel):
    run_id: str
    statuses: dict[str, int]
    baseline_incorrect: int
    failures: list[HuntFailurePreview]


class HuntCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_id: str = Field(min_length=1, max_length=128)
    dataset_id: str = Field(min_length=1, max_length=128)
    strategies: list[str]
    transforms: list[str]
    budget: int = Field(ge=0, le=30)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    timeout_s: int = Field(default=600, ge=1, le=3600)


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["preserved", "not_preserved", "uncertain"]
    reviewer_name: str | None = Field(default=None, max_length=100)
