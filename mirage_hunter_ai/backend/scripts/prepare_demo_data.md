# Demo data setup

The demo model and dataset are **not committed** (`*.onnx` and data are git-ignored). Get them from the
AI owner and keep them outside the repo, e.g. `../demo-data/`.

```text
demo-data/
  model/                          -> MIRAGEHUNTER_ARTIFACT_DIR
    mobilenetv3_imagenette.onnx
    model_manifest.json
    class_to_idx.json
    preprocessing.json
    onnx_parity_report.json
  dataset/                        -> MIRAGEHUNTER_DATASET_DIR
    images/*.png                  (Imagenette *validation* images, never training images)
    labels.csv                    (header: image_filename,ground_truth_label; labels are class ids from class_to_idx.json)
```

Known hashes (from `docs/ai/ai-handoff.md`, Kaggle export run 370485049):

| File | SHA256 |
|---|---|
| Export ZIP `miragehunter-onnx-cpu-370485049.zip` | `41477229674787ce0e61242f9d6e6f89a27f501513ed6befdde4b055f314387b` |
| `mobilenetv3_imagenette.onnx` | `100fd0a6d8c8a30599060a2738f5e1895560e14812221275095913d7c2048e6c` |

The backend re-checks the manifest hashes at start-up and refuses to register a bundle that does not match.
Check by hand with `sha256sum demo-data/model/*`.

Verified on 2026-12-03 with the files received from the AI owner: 5 bundle files, hashes match the manifest,
parity report `passed` on 32 samples; dataset has 92 validation images over all 10 classes.

## Docker / Render

Zip each folder and host the ZIPs (e.g. as GitHub release assets), then set
`DEMO_BUNDLE_URL`, `DEMO_BUNDLE_SHA256`, `DEMO_DATASET_URL`, `DEMO_DATASET_SHA256`.
`scripts/fetch_demo_data.py` downloads, verifies the SHA256 and extracts them at container start.
