# AI library import into the monorepo — 17 November 2026

The import began on a local `AI` branch created from `main` at commit `ac5acc52daee47e153c9de48354b1907a9ea6568`. The existing remote `AI` and `main` branches were untouched at this stage.

| Original workspace path | Monorepo path under `mirage_hunter_ai/` |
|---|---|
| `backend/app/{models,transforms,hunter,evaluation}` | `ai-service/app/{models,transforms,hunter,evaluation}` |
| `backend/app/hunter/minimizer.py` | `ai-service/app/minimization/minimizer.py` |
| `backend/app/classification.py` and `replay.py` | `ai-service/app/pipelines/` |
| `backend/tests` and `tools` | `ai-service/tests` and `ai-service/tools` |
| `experiments` and `docs` | `experiments` and `docs/ai` |
| Kiro AI specification and steering | The corresponding AI namespace under `.kiro/` |

The import preserved the then-current frontend, Java backend, Compose setup, product brief, settings, and health endpoint. It supplied the configurable ONNX CPU adapter, labelled data loader, baseline metrics, the four Hunter policies, validity and oracle logic, minimization, replay, regression export, and cooperative cancellation. The AI library was available to the backend through the documented integration contract. [Library setup](../../ai-service/README.md)

## Verification at import

- **167 tests passed**: 166 imported AI tests and one existing health test. Ruff was clean.
- The import path resolved to this monorepo's `ai-service/app/pipelines/classification.py`.
- The trained MobileNet smoke used three labelled images, three search queries, nine workflow inferences, and 15 progress events. Three replays succeeded and incurred separate inference.
- The notebooks, schemas, and Kaggle source bundle were rebuilt for the new directory layout. The updated notebooks had no outputs. Earlier Kaggle runs retained their original source hashes. [Validation record](monorepo-validation.json) · [Test output](test-results-monorepo.xml) · [Smoke response](integration/monorepo-smoke-response.json)

## Environment and provenance

The scaffold targeted Python 3.11 and the AI package supported 3.11–3.13. Windows Application Control prevented execution of the newly downloaded interpreter and some DLLs. The tests used the available Python 3.12.14 environment and the new import path. Docker and Python 3.11 had no verification record at the time of import.

Model weights and images were kept in ignored local artifact directories. The supplied specification and reference documents were preserved in [their original form](references/original-ai-spec.md). Codex moved the code and updated import paths. Kiro's specifications, steering, review, and tests came from the earlier recorded session. [Kiro evidence](kiro-usage.md)
