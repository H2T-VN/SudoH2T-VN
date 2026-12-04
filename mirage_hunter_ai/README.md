# MirageHunter AI monorepo

The [repository overview](../README.md) contains the live demo, the recorded walkthrough, and instructions for running the integrated app. The submission uses React and TypeScript under [frontend_new](frontend_new/), a FastAPI and SQLite job backend under [backend](backend/), and the ONNX CPU library under [ai-service](ai-service/).

## Workflows

- **Public demo.** Run the reviewed MobileNetV3-Small model on the 92-image Imagenette subset. Inspect the baseline, candidates, and downloadable replay evidence.
- **Local workspace.** Register a reviewed `model.onnx` with its `model_manifest.json` and a separate dataset with `images/` and `labels.csv`. Start a hunt on a compatible pair. [Bundle contract](docs/ai/custom-classification.md)
- **Kaggle.** See the [training, ONNX export, and benchmark instructions](experiments/README.md) and [recorded run hashes](docs/ai/kaggle-run-status.json).

The previous Java service and frontend scaffold are retained for reference. Use the integrated frontend and FastAPI service to reproduce the Kiroween recording. [Recorded chapters](../docs/submission/DEMO_VIDEO.md)

## Kiro evidence

Kiro helped specify the AI library, set steering rules, review code, and add 53 edge-case tests across 25 topics. [AI journal](docs/ai/kiro-development-log.md) · [Backend journal](docs/kiro-journal.md)
