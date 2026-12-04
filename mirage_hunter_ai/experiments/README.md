# Run MirageHunter on Kaggle

The notebooks train the MobileNetV3-Small Imagenette demo, export and verify it, and benchmark the Hunter strategies. Other trained ONNX classifiers can be evaluated directly through the [configurable adapter](../docs/ai/custom-classification.md). Rebuilt source remains `NOT_RUN` until a new Kaggle version completes. [Run evidence and source hashes](../docs/ai/kaggle-run-status.json)

## Prepare the notebooks

Run `python ai-service/tools/build_kaggle_bundle.py` from `mirage_hunter_ai/`. The source bundle contains AI code, scripts, and configuration. The notebook bootstrap verifies the embedded bundle's SHA-256 before extracting it. Model and dataset files are supplied separately.

Attach Imagenette-160 or Imagenette-320 as an input. Provide both `train/<WNID>/` and `val/<WNID>/` for all 10 classes. The loader accepts the official TGZ and extracts it into a hashed cache. If needed, set `DATASET_ROOT` or the training config's dataset root explicitly. Enable internet for dependencies and pretrained weights. Use a GPU for training if available.

## 01 — Fine-tune MobileNetV3-Small

Open `01_train_mobilenetv3_imagenette.ipynb`, configure the Imagenette input, and run `train(config)`. Defaults are seed 42, eight epochs, batch size 64, learning rate 0.0001, and early-stopping patience three. The first two epochs train the classifier head. The default configuration then unfreezes the last two blocks.

Split the original training folder into stratified train and development sets. Use the original validation folder as the held-out project test split only after selecting the checkpoint by development loss. Imagenette is drawn from ImageNet. Pretraining on ImageNet limits the independence claim for this split.

The output records split hashes, class mapping, preprocessing, training history, environment, and actual evaluation results. Checkpoints and outputs appear under `/kaggle/working/`. To resume, configure the previous trusted `training_resume.pth` with matching seed, split, batch size, learning rate, and unfreezing policy. Use a fresh output directory for a completed evaluation. A hyperparameter change starts a new experiment.

## 02 — Export to ONNX and verify parity

Open `02_export_verify_onnx.ipynb` with the training output and the same Imagenette input. The export uses ONNX opset 17 and a logits tensor of shape `[N, 10]`. Test at least 20 development images. Check independent preprocessing and compare logits and top-1 predictions. Keep the parity report even when verification fails. Deploy only a verified export.

The CPU deployment bundle contains the ONNX model, class mapping, preprocessing, model manifest, and parity report. Keep the PyTorch checkpoint on Kaggle. Its deployment adapter checks the manifests and parity evidence.

## 03 — Benchmark the Hunter strategies

Open `03_hunter_benchmark.ipynb` and attach the verified export. Run Random, TPE-only, LinUCB-only and Hybrid with seeds `42`, `123`, and `2026`, using the same eligible sources and schedule. The default search budget is 200 queries per run. Freeze the configuration before held-out evaluation. Reset model search state between runs.

The output includes `benchmark.csv`, `aggregate.json`, candidate counts with sample standard deviations, run settings, trials, images, and fingerprints. The default quality screen yields candidates. Confirmation requires a label-preservation review. Linux process high-water RAM is cumulative and cannot be read as an independent measurement for each strategy.

## Verified historical runs

- **Training `370340546`** completed eight epochs on two T4 GPUs on 16 November 2026. Development accuracy was **97.32%**. Held-out project accuracy was **96.80%** on **500 images**. The earlier run `370337350` stopped at TGZ input loading.
- **Export `370485049`** completed on CPU on 17 November 2026. All **32** development top-1 predictions matched. Maximum absolute logit difference was **0.0000276566**. The preprocessing difference was zero. The downloaded ZIP and its recorded hashes matched.
- **Benchmark `370489176`** completed **12 runs** and **2,400 search queries**. It recorded **75 candidates**, with zero confirmed failures pending semantic review. Three cases from the deployment bundle replayed locally. [Benchmark details](../docs/ai/benchmark-370489176.md) · [Run IDs and provenance](../docs/ai/kaggle-run-status.json)

Use Kaggle's **Save Version → Save & Run All** for measured outputs. Publish only artifacts and case evidence that the team has permission to share.
