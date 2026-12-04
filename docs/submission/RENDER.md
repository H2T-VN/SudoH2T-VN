# Deploy the judging demo on Render

The submission source is on `main`. Keep the existing inference service and its reviewed model and dataset settings. The live public demo uses the Node frontend configuration described below.

| Setting | Value |
|---|---|
| GitHub repo | `H2T-VN/SudoH2T-VN` |
| Branch for a new deployment | `main` |
| Runtime | Docker |
| Root directory | `mirage_hunter_ai` |
| Dockerfile | `backend/Dockerfile` relative to the root directory |
| Build context | `.` relative to the root directory |
| Health check | `/health` |

In the service settings, record the current branch and deploy before switching. Update the branch, then start a manual deploy of the latest commit if Render does not start one automatically. The Docker image builds the React app and serves it and FastAPI from the same origin. Keep existing `DEMO_BUNDLE_URL`, `DEMO_BUNDLE_SHA256`, `DEMO_DATASET_URL` and `DEMO_DATASET_SHA256` values when they already point to the working demo assets.

If the inputs need to be restored, use the verified MobileNet ONNX bundle and the 92-image Imagenette dataset ZIP. The model ZIP has the manifest and ONNX at its root. The dataset ZIP has `images/` and `labels.csv` at its root. Set each ZIP's SHA256 in the corresponding environment variable. Keep credentials and private artifact URLs in Render's environment settings.

## Acceptance checks before using the link in Devpost

1. Confirm the deploy commit matches the GitHub branch and Render marks the deploy live.
2. Open the public root URL in a signed-out browser. It should load the MirageHunter page and show the MobileNet demo and the 92-image dataset.
3. Run **Hybrid**, **30** queries, seed **2026**. Confirm that the progress reaches completion and the original and transformed images load when a candidate is found.
4. Download the report ZIP. Confirm it contains `baseline.json`, `report.json`, `trials.csv` and `test_regression.py`.

If the service is live but the app shows unavailable assets, check the deploy log for model/dataset fetch errors or SHA256 mismatches before submitting the link.

[Render deployment documentation](https://render.com/docs/deploys)

## Free web frontend with the existing inference service

The live competition demo uses this setup. The deployment was initially configured for `kiroween-submission`. The GitHub default branch contains the same submission source. [Open the public demo](https://miragehunter-kiroween.onrender.com/).

When the existing Render service is managed in another workspace, deploy the frontend as a separate Node web service from the same repository and branch:

| Setting | Value |
|---|---|
| Runtime | Node |
| Root directory | `mirage_hunter_ai/frontend_new` |
| Build command | `npm ci --no-audit --no-fund && npm run build` |
| Start command | `node serve-demo.mjs` |
| Health check | `/health` |

This frontend uses the existing public inference service. It forwards only the demo catalog, bounded Hunts, results, evidence and report downloads. The reviewed model and dataset remain on the inference service. Use the same acceptance checks before putting the new frontend URL in Devpost.
