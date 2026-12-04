# Demo video walkthrough

The edited recording runs **2:56**. It shows the local own-model workflow, a separate MobileNet sample hunt, and the English Kiro evidence. The public Render app runs the MobileNet sample. See the [local setup](../../README.md#run-locally) to try the model registration workflow. [Watch the recording on YouTube](https://www.youtube.com/watch?v=T2NCeALL0nE)

- **0:00** — Introduce MirageHunter and open **Test your own model**.
- **0:39** — Register the PneumoScore ResNet18-ECA ONNX bundle and select the newly registered model.
- **1:07** — Register a dataset with 20 labelled images.
- **1:36** — Run a five-query Hybrid hunt using PneumoScore. The clean baseline is 20/20 and the hunt finds zero candidates within that budget.
- **2:05** — Switch to **Use sample model** with MobileNetV3-Small and the 92-image Imagenette subset, then run a 30-query Hybrid hunt.
- **2:37** — Show the MobileNet candidate. After blur, the prediction changes from `chain saw` to `parachute`. The results panel offers evidence and replay tests for download.
- **2:40** — Open [How we used Kiro](DEVPOST.md#how-we-used-kiro), including the 53 parameterized AI test cases.

The footage was captured before the submission branch was merged into `main`. The [default branch](https://github.com/H2T-VN/SudoH2T-VN) now contains the submission source and evidence.
