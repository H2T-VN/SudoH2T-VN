#!/usr/bin/env bash
# PostToolUse / write — run pytest for the affected package.
# Receives PostToolUse event JSON on stdin.
# Exit 1 only when tests actually fail; exit 0 for all other outcomes.

set -uo pipefail

# --- helpers -----------------------------------------------------------------

warn() { printf '[run-tests] WARNING: %s\n' "$*" >&2; }
info() { printf '[run-tests] %s\n' "$*"; }

# --- interpreter selection ---------------------------------------------------
# Priority: package venv → python3 → python.

pick_python() {
  local venv_bin="$1"
  if [ -x "$venv_bin" ]; then
    printf '%s' "$venv_bin"
    return
  fi
  local candidate
  for candidate in python3 python; do
    if command -v "$candidate" >/dev/null 2>&1; then
      printf '%s' "$candidate"
      return
    fi
  done
  printf ''
}

PYTHON_PARSE="$(pick_python "")"
if [ -z "$PYTHON_PARSE" ]; then
  warn "No Python interpreter found — skipping tests"
  exit 0
fi

# --- capture stdin -----------------------------------------------------------

stdin_data="$(cat)"

# --- debug logging -----------------------------------------------------------
# Opt-in only: set HOOK_DEBUG=1 to append raw stdin to .kiro/hook-debug.log.
if [ "${HOOK_DEBUG:-0}" = "1" ]; then
  {
    mkdir -p .kiro
    printf '=== run-tests %s ===\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" >> .kiro/hook-debug.log
    printf '%s\n\n' "$stdin_data"                                        >> .kiro/hook-debug.log
  } 2>/dev/null || true
fi

# --- extract file path -------------------------------------------------------
# Search the full JSON object recursively for string values under keys:
#   path, file_path, filePath
# Also looks inside any dict at any nesting depth up to 6.
# stdin is already captured — pass via printf, not re-read from stdin.

file_path="$(printf '%s' "$stdin_data" | "$PYTHON_PARSE" -c '
import sys, json

PATH_KEYS = {"path", "file_path", "filePath"}

def find_path(obj, depth=0):
    if not isinstance(obj, dict) or depth > 6:
        return ""
    for key in PATH_KEYS:
        v = obj.get(key)
        if isinstance(v, str) and v.strip():
            return v
    for v in obj.values():
        if isinstance(v, dict):
            r = find_path(v, depth + 1)
            if r:
                return r
    return ""

try:
    d = json.loads(sys.stdin.read())
    print(find_path(d))
except Exception:
    print("")
' 2>/dev/null || true)"

if [ -z "$file_path" ]; then
  exit 0
fi

# --- normalise path ----------------------------------------------------------
# Strip workspace root prefix so both absolute and relative paths match.
ws_root="${PWD}/"
file_path="${file_path#"$ws_root"}"
file_path="${file_path#./}"

# --- decide which suite to run -----------------------------------------------

run_backend=0
run_ai_service=0

case "$file_path" in
  backend/*)
    if [ -d "backend/tests" ]; then
      run_backend=1
    else
      info "backend/tests not found — skipping (file: $file_path)"
    fi
    ;;
  ai-service/*)
    run_ai_service=1
    ;;
esac

if [ "$run_backend" -eq 0 ] && [ "$run_ai_service" -eq 0 ]; then
  exit 0
fi

# --- run backend tests -------------------------------------------------------

if [ "$run_backend" -eq 1 ]; then
  PYTHON="$(pick_python "backend/.venv/bin/python")"
  if [ -z "$PYTHON" ]; then
    warn "No Python interpreter for backend tests — skipping"
    exit 0
  fi
  if ! "$PYTHON" -m pytest --version >/dev/null 2>&1; then
    warn "pytest not available in $PYTHON — skipping"
    exit 0
  fi
  info "Running backend tests (python: $PYTHON) …"
  tmpout="$(mktemp)"
  if "$PYTHON" -m pytest -q -x backend/tests >"$tmpout" 2>&1; then
    info "backend/tests passed — $(tail -1 "$tmpout")"
    rm -f "$tmpout"
  else
    printf '[run-tests] backend/tests FAILED — last 40 lines:\n' >&2
    tail -40 "$tmpout" >&2
    rm -f "$tmpout"
    exit 1
  fi
fi

# --- run ai-service tests ----------------------------------------------------

if [ "$run_ai_service" -eq 1 ]; then
  PYTHON="$(pick_python "ai-service/.venv/bin/python")"
  if [ -z "$PYTHON" ]; then
    warn "No Python interpreter for ai-service tests — skipping"
    exit 0
  fi
  if ! "$PYTHON" -m pytest --version >/dev/null 2>&1; then
    warn "pytest not available in $PYTHON — skipping"
    exit 0
  fi
  info "Running ai-service tests (python: $PYTHON) …"
  tmpout="$(mktemp)"
  case "$PYTHON" in
    /*)  _py_cmd="$PYTHON" ;;
    */*) _py_cmd="$PWD/$PYTHON" ;;
    *)   _py_cmd="$PYTHON" ;;
  esac
  if (cd ai-service && "$_py_cmd" -m pytest -q -x) >"$tmpout" 2>&1; then
    info "ai-service tests passed — $(tail -1 "$tmpout")"
    rm -f "$tmpout"
  else
    printf '[run-tests] ai-service tests FAILED — last 40 lines:\n' >&2
    tail -40 "$tmpout" >&2
    rm -f "$tmpout"
    exit 1
  fi
fi

exit 0
