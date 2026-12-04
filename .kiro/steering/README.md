# Steering index

| File | Inclusion | Purpose |
|------|-----------|---------|
| `product.md` | always | Product scope, MVP features, failure taxonomy, integrity rule, non-goals |
| `tech.md` | always | Verified stack: React 19 + Vite 8 frontend; Python FastAPI backend; ai-service library; test and deploy approach |
| `structure.md` | always | Repo layout, folder ownership, deprecated backend-service note |
| `backend.md` | `backend/**` | Route table, async job pattern, upload safety, security constraints, test requirements |
| `ai-standards.md` | `ai-service/**`, `experiments/**` | AI/ML integrity, failure oracle, query budget accounting, reproducibility, deployment safety, Kaggle workflow |

## Hooks

Command-only hooks in `.kiro/hooks/`; scripts in `scripts/hooks/` (all `chmod +x`).

| File | Trigger | Timeout | Purpose |
|------|---------|--------:|---------|
| `test-after-write.json` | `PostToolUse` (matcher: `write`) | 180 s | After any file write, runs `python -m pytest -q -x backend/tests` for files under `backend/`, or `pytest -q -x` inside `ai-service/` for files under `ai-service/`. Silent for all other paths. |
| `guard-shell.json` | `PreToolUse` (matcher: `shell`) | 10 s | Blocks shell commands that contain `rm -rf`, `git push --force/-f`, `git reset --hard`, `git add` of `.env` files, or `git add` of model artifact files (`*.onnx`, `*.pt`, `*.pth`, `*.pkl`, `*.keras`, `*.ckpt`) or the `artifacts/` folder. Exits 2 to block (Kiro CLI requires exit 2 on `PreToolUse`; exit 1 is a non-blocking error). |
| `session-context.json` | `SessionStart` | 15 s | Injects current git branch, `git status -s` (up to 20 lines), and up to 15 unchecked `- [ ]` tasks from `.kiro/specs/*/tasks.md` into the agent context. |
| `kiro-journal.json` | `Stop` | 15 s | Appends a Markdown table row (ISO timestamp, branch, `git diff --stat` tail) to `docs/kiro-journal.md`. Creates the file with a header if missing. Never fails. |
