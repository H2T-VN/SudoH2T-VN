# MirageHunter AI · Devpost draft

## Project fields

- **Project name** — MirageHunter AI
- **Team** — H2T
- **Category** — Frankenstein
- **Tagline** — Find reproducible image-classification failures before deployment.
- **Built with** — React, TypeScript, Vite, FastAPI, SQLite, Python, ONNX Runtime, Optuna, NumPy, Pillow, Kaggle and Kiro IDE.
- **Source** — [Public GitHub repository](https://github.com/H2T-VN/SudoH2T-VN) with the submission on `main` and the [MIT License](../../LICENSE).
- **Try it out** — [Live MirageHunter demo](https://miragehunter-kiroween.onrender.com/). MobileNet, the 92-image baseline, the full 30-query Hybrid run and its evidence were verified on the public deployment.
- **Video** — [MirageHunter AI | Kiroween 2026 Demo | Team H2T](https://www.youtube.com/watch?v=T2NCeALL0nE) (public, 2:56). See [video chapters](DEMO_VIDEO.md).

## Inspiration

A classifier can score well on clean images and still change its answer when an image is blurred, dimmed, compressed or noisy. We wanted a repeatable way to find those cases before a model reaches production.

## What it does

MirageHunter runs a clean baseline against labelled images, then searches for inputs that change the classifier's decision. The competition demo uses a reviewed MobileNetV3-Small model fine-tuned on Imagenette and exported to ONNX. You can run a hunt, track its progress, compare the original and transformed predictions, and download the report and replay tests. A prediction change is a candidate until someone reviews whether the transformation preserved the correct label.

The video first shows a local engineer registering a PneumoScore ONNX bundle and its separate labelled dataset. That five-query hunt completes with 20/20 clean predictions and zero candidates. It then shows a separate MobileNet sample hunt that finds the blurred chain-saw candidate.

## Why Frankenstein

We combined metamorphic testing and an ONNX inference runtime with a contextual bandit and Bayesian optimization. LinUCB uses image context to select a transformation family. TPE searches its severity. The same harness can run Random, TPE Only and LinUCB Only as separate strategies. Each recorded trial keeps the seed, transformation and model fingerprint needed for replay.

## How we used Kiro

We used Kiro IDE to turn the AI workflow into requirements, design and implementation tasks. Steering kept the review focused on output parity, labelled baselines, reproducibility and the distinction between candidates and confirmed failures. Kiro wrote an edge-case suite covering 53 parameterized cases across 25 topics. The team also used a Kiro specification for the Hunt API and kept a backend hook journal. The linked evidence shows the artifacts and the scope of the observed Kiro work.

[AI Kiro usage](../../mirage_hunter_ai/docs/ai/kiro-usage.md) · [Kiro development journal](../../mirage_hunter_ai/docs/ai/kiro-development-log.md) · [Backend Kiro journal](../../mirage_hunter_ai/docs/kiro-journal.md).

## What we learned

Accuracy on clean images and robustness under transformations answer different questions. In a measured MobileNet demo run, the clean baseline used 92 labelled images and the 30-query Hybrid run found one candidate. After blur, the model changed its prediction from chain saw to parachute. The case remained a candidate pending review.

## Testing instructions

The hosted demo requires no login and uses MobileNetV3-Small. The upload workflow in the video runs locally from the same source. Follow [Test your own model locally](OWN_MODEL.md) for a loopback-only test build and two public bundles you can register through the browser.

1. Open the web app and confirm that MobileNetV3-Small and the reviewed 92-image Imagenette subset load.
2. Select **Hybrid**, leave the budget at **30** and the seed at **2026**, then start a hunt.
3. Wait for **Completed**. Review clean accuracy, candidate counts and any available before/after images.
4. Download the report ZIP. It includes the baseline, trial CSV and the replay test. A free host may take a little longer to start after inactivity.

## Reused work and scope

Imagenette, Torchvision and other standard dependencies are external resources. The PneumoScore Keras model and YOLOv8n-OBB raindrop checkpoint come from pre-existing projects. The recording shows the PneumoScore ONNX export in a local workspace. The public Render demo and its reported MobileNet measurements use Imagenette.

## Before final submission

- Confirm GitHub displays the MIT License and the submitted source tree contains root `.kiro/`.
- Verify the deployed app and the public YouTube URL in a signed-out browser.
- To enter the student bonus, collect each eligible student's school, degree, year, academic email and LinkedIn profile. Enter their details only in the relevant Devpost fields.
- Have the authorized team representative review the entry and submit it before the deadline.
