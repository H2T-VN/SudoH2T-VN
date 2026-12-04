import type { DatasetRecord, HealthData, ModelRecord, StrategyOption } from "../services/types";

export const mockHealth: HealthData = {
  status: "Unavailable",
  service: "Sample data",
  onnx_runtime: "Unavailable",
  queue: "Unavailable",
  ram: "Unavailable",
  cpu: "Unavailable",
  version: "Unavailable",
};

export const mockModels: ModelRecord[] = [
  {
    id: "demo-mobilenet-v3",
    name: "MobileNetV3-Small",
    architecture: "CNN · ONNX",
    task: "Classification of the photograph",
    class_count: 5,
    size_mb: 9.8,
    approved: true,
    source: "demo",
    description: "Demo model for workflow testing of durability.",
    validation: "The demo bundle has minimal metadata.",
  },
  {
    id: "demo-resnet-50",
    name: "ResNet-50",
    architecture: "CNN · ONNX",
    task: "Classification of the photograph",
    class_count: 5,
    size_mb: 97.6,
    approved: true,
    source: "demo",
    description: "The demo model is used to compare the label map.",
    validation: "The demo bundle has minimal metadata.",
  },
];

export const mockDatasets: DatasetRecord[] = [
  {
    id: "demo-imagenette-test",
    name: "Imagenette test",
    format: "Images + labels.csv",
    image_count: 3925,
    class_count: 10,
    classes: ["tench", "English springer", "cassette player", "chain saw", "church", "French horn", "garbage truck", "gas pump", "golf ball", "parachute"],
    distribution: [
      { label: "tench", count: 394 },
      { label: "English springer", count: 388 },
      { label: "cassette player", count: 401 },
      { label: "chain saw", count: 376 },
      { label: "church", count: 390 },
      { label: "French horn", count: 402 },
      { label: "garbage truck", count: 386 },
      { label: "gas pump", count: 397 },
      { label: "golf ball", count: 391 },
      { label: "parachute", count: 400 },
    ],
    preview_images: ["/example-dog.jpg", "/example-dog.jpg", "/example-dog.jpg"],
    source: "demo",
    validation_issues: [],
    updated_at: "Sample data",
  },
];

export const mockStrategies: StrategyOption[] = [
  { id: "random", label: "Random Search", description: "Randomly selected variations and intensities in the space have been reported." },
  { id: "tpe", label: "TPE Only", description: "The priority parameters have better signals than the previous rounds." },
  { id: "linucb", label: "LinUCB Only", description: "Choose the variance according to the context signal and the degree of uncertainty." },
  { id: "hybrid", label: "Hybrid LinUCB + TPE", description: "Combine the two search signals; no default is better than any strategy." },
];

export const mockTransforms = [
  { id: "brightness", label: "brightness", description: "Changes in brightness" },
  { id: "blur", label: "blur", description: "Blur the image" },
  { id: "noise", label: "noise", description: "Add noise" },
  { id: "jpeg", label: "JPEG", description: "Printing of JPEG" },
];

export const mockHuntDefaults = {
  budget: 1000,
  seed: 1042,
  timeout_s: 900,
  max_budget: 100000,
};

export const mockValidationRules = {
  maxClassRatio: 5,
};

export const mockPlaygroundResponses: Record<string, unknown> = {
  "/health": mockHealth,
  "/api/models": { items: mockModels },
  "/api/datasets": { items: mockDatasets },
  "/api/hunts": { items: [] },
};
