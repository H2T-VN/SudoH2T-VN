# MirageHunter AI

MirageHunter helps engineers evaluate trained ONNX image classifiers before deployment. Register an ONNX bundle and a labelled image dataset in a local workspace, run a clean baseline, then search for input changes that make the model predict incorrectly. Inspect the original and transformed images side by side and download evidence for replay.

**Kiroween 2026 · Frankenstein · Team H2T**

- [Open the live demo](https://miragehunter-kiroween.onrender.com/)
- [Test your own model locally](docs/submission/OWN_MODEL.md)
- [Watch the demo video on YouTube](https://www.youtube.com/watch?v=T2NCeALL0nE)
- [Devpost submission draft](docs/submission/DEVPOST.md)
- [Render deployment and acceptance checks](docs/submission/RENDER.md)
- [Recorded demo walkthrough and timestamps](docs/submission/DEMO_VIDEO.md)
- [Original team proposal in Vietnamese](mirage_hunter_ai/docs/ai/references/product-readme-supplied.md)

## Try the demo

The public Render demo uses a reviewed MobileNetV3-Small model with 92 labelled Imagenette images.

Choose **Hybrid**, **30** transformation queries and seed **2026**. MirageHunter checks the clean images first, then searches brightness, blur, noise and JPEG changes. Once the hunt finishes, view any cases and download the report ZIP.

The published demo run on the reviewed 92-image subset found one candidate in 30 queries. A blurred image changed from chain saw to parachute. Visual review is required to confirm that the correct class was preserved. [Measured API result](https://miragehunter-backend.onrender.com/api/hunts/527f39e3f56b4ea09f94a1ec66ca0252/results)

## Run locally

You need Docker. The two reviewed bundles are optional if you are starting with your own model. The sample model folder contains the ONNX file, manifest, class mapping, preprocessing and parity report. The dataset folder contains `images/` and `labels.csv`.

1. Prepare the deployment bundle from the [Kaggle ONNX export](https://www.kaggle.com/code/hungdeptrai123456/h2t-miragehunter-02-export-verify-onnx/notebook?scriptVersionId=370485049) or reproduce it using the [training and export source](mirage_hunter_ai/experiments/). See [dataset preparation](mirage_hunter_ai/datasets/README.md) to rebuild the exact 92-image subset.
2. From `mirage_hunter_ai/`, build the app. Mount the reviewed bundles locally or set the four bundle URL and SHA256 variables in [the example environment](mirage_hunter_ai/.env.example).

```sh
docker build -f backend/Dockerfile -t miragehunter .
docker run --rm -p 127.0.0.1:8000:8000 \
  -e MIRAGEHUNTER_PUBLIC_DEMO=0 \
  -v "$PWD/demo-data/model:/data/demo/model:ro" \
  -v "$PWD/demo-data/dataset:/data/demo/dataset:ro" \
  miragehunter
```

For a workspace with your own model only, omit the two mount arguments. Open `http://localhost:8000/` and choose **Test your own model**. Register a ZIP containing `model.onnx` and `model_manifest.json`, then register a second ZIP containing `images/` and `labels.csv`. Select an approved model and a compatible dataset before starting a hunt. Keep this upload mode bound to loopback. [Model and dataset contract](mirage_hunter_ai/docs/ai/custom-classification.md)

## Source and evidence

| Component | Location |
|---|---|
| React and TypeScript frontend | [frontend_new](mirage_hunter_ai/frontend_new/) |
| FastAPI, SQLite, worker and reporting | [backend](mirage_hunter_ai/backend/) |
| ONNX adapters, transformations and Hunter | [ai-service](mirage_hunter_ai/ai-service/) |
| Training, export and benchmarks | [experiments](mirage_hunter_ai/experiments/) |
| Kiro specs and steering | [.kiro](.kiro/) |

Kiro IDE contributed the AI specs, steering, code review and edge-case tests. The backend has a Hunt API spec and a Kiro hook journal. [Evidence and attribution](.kiro/README.md)

The recording uses PneumoScore ResNet18-ECA for the local own-model workflow and MobileNetV3-Small for a candidate failure. The X-ray model and dataset come from prior work. [Existing-work disclosure](mirage_hunter_ai/docs/existing-work-disclosure.md)

## License

MirageHunter's original source code and documentation are available under the [MIT License](LICENSE). Third-party dependencies, datasets, model weights and assets retain their respective terms.
