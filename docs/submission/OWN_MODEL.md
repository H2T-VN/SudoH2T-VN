# Test your own model locally

This workspace reproduces the **Test your own model** screen in the [demo video](https://www.youtube.com/watch?v=T2NCeALL0nE). It uses the integrated frontend, FastAPI API, and ONNX CPU worker from this repository. Model and dataset ZIPs are processed on the machine running the workspace.

## Start the workspace

Download and extract the [source archive](https://github.com/H2T-VN/SudoH2T-VN/archive/refs/heads/main.zip), or clone this repository. With Docker running, open a terminal in the extracted source and run:

```sh
cd mirage_hunter_ai
docker build -f backend/Dockerfile -t miragehunter-local .
docker run --rm -p 127.0.0.1:8000:8000 -e MIRAGEHUNTER_PUBLIC_DEMO=0 miragehunter-local
```

Open **http://127.0.0.1:8000/**. Keep the upload-enabled workspace bound to loopback. The public Render link runs the curated sample.

## Register a model and dataset

1. Open **Test your own model**. Download the [sample model ZIP](https://github.com/H2T-VN/SudoH2T-VN/releases/download/demo-data-v1/miragehunter-demo-model.zip) and the [sample dataset ZIP](https://github.com/H2T-VN/SudoH2T-VN/releases/download/demo-data-v1/miragehunter-demo-dataset.zip). Use those files to exercise the upload workflow, or supply your own reviewed bundles.
2. Under **Model ZIP**, select the model ZIP and click **Register model zip**. Successful validation adds the model to **Target model**.
3. Under **Dataset ZIP**, select the dataset ZIP and click **Register dataset zip**. Select the registered dataset under **Labelled dataset**.
4. Choose **Hybrid**, enter a query budget of **30** and seed **2026**, and click **Start hunt**. Inspect the baseline, compare any candidate images, and download the evidence and replay tests.

For a custom classifier, package `model.onnx` and `model_manifest.json` in the model ZIP. The separate dataset ZIP contains `images/` and `labels.csv`. The manifest defines the preprocessing, output format, and label order. [Bundle format and compatibility limits](../../mirage_hunter_ai/docs/ai/custom-classification.md)
