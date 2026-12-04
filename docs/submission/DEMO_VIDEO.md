# Demo recording · target 2:20

Record the working MirageHunter page. Use English narration or English captions. Keep personal names, browser accounts, cloud secrets and private datasets out of the recording. The walkthrough works without background music.

| Time | Show on screen | Narration or captions |
|---|---|---|
| 0:00–0:18 | Live MirageHunter home, target name and dataset size | “MirageHunter tests image classifiers for failures that clean accuracy can miss. This run tests MobileNetV3-Small on 92 labelled Imagenette images using ONNX Runtime on CPU.” |
| 0:18–0:38 | Hybrid, budget 30 and seed 2026. Click Start hunt. | “Hybrid uses LinUCB to choose among brightness, blur, noise and JPEG compression. TPE searches the severity.” |
| 0:38–0:58 | Job progress. Cut to the same run after it completes if needed. | “The clean baseline checks the original images. The query counter tracks transformation tests separately.” |
| 0:58–1:30 | Results, clean metrics and the actual before/after images. | “This test case starts with a correct chain-saw prediction. After blur, the classifier predicts parachute. MirageHunter flags it as a candidate so a reviewer can check whether the correct label stayed the same.” |
| 1:30–1:53 | Download the ZIP and show the real report, trial CSV and replay test filenames. | “The report preserves the parameters and evidence. A regression test can replay the case against the same model fingerprint.” |
| 1:53–2:20 | Root `.kiro/`, AI usage and Kiro development journal. | “We used Kiro IDE for specs, steering and edge-case tests. The AI and backend journals record what Kiro contributed.” |

Verify the recorded results before export. If the run has no candidate, show that result and use a separately verified run for the evidence example. Confirm the finished video's duration is under 3 minutes and its YouTube visibility is Public.
