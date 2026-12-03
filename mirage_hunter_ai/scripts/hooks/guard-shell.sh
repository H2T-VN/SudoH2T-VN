#!/usr/bin/env bash
# PreToolUse / shell — block dangerous or policy-violating shell commands.
# Receives PreToolUse event JSON on stdin.
# Exit 2 + message on stderr to block (Kiro CLI requires exit 2 for PreToolUse blocks).
# Exit 1 is treated as a non-blocking hook error; exit 0 allows the tool call.
#
# Debug: set HOOK_DEBUG=1 to append raw stdin to .kiro/hook-debug.log.

set -uo pipefail

# --- helpers -----------------------------------------------------------------

block() {
  printf '[guard-shell] BLOCKED: %s\n' "$*" >&2
  exit 2
}

# --- capture stdin -----------------------------------------------------------

stdin_data="$(cat)"

# --- debug logging -----------------------------------------------------------
# Opt-in only: set HOOK_DEBUG=1 to append raw stdin to .kiro/hook-debug.log.
if [ "${HOOK_DEBUG:-0}" = "1" ]; then
  {
    mkdir -p .kiro
    printf '=== guard-shell %s ===\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" >> .kiro/hook-debug.log
    printf '%s\n\n' "$stdin_data"                                          >> .kiro/hook-debug.log
  } 2>/dev/null || true
fi

# --- extract command string --------------------------------------------------
# The actual schema Kiro sends may differ from what the docs show, so we
# search the full JSON object recursively for any string value under a key
# named: command, cmd, args, input, tool_input, toolInput.
# This is intentionally broad; pattern checks are the authority, not key names.

EXTRACT_PY='
import sys, json

TARGET_KEYS = {"command", "cmd", "args", "input", "tool_input", "toolInput"}

def collect_strings(obj, depth=0):
    """Return all string values from TARGET_KEYS anywhere in obj."""
    if depth > 6 or not isinstance(obj, dict):
        return []
    results = []
    for k, v in obj.items():
        if k in TARGET_KEYS:
            if isinstance(v, str) and v.strip():
                results.append(v)
            elif isinstance(v, dict):
                results.extend(collect_strings(v, depth + 1))
        elif isinstance(v, dict):
            results.extend(collect_strings(v, depth + 1))
        elif isinstance(v, list):
            for item in v:
                if isinstance(item, dict):
                    results.extend(collect_strings(item, depth + 1))
    return results

try:
    d = json.loads(sys.stdin.read())
    hits = collect_strings(d)
    # Join all candidates with a newline so the shell can grep each one.
    print("\n".join(hits))
except Exception:
    pass
'

cmd=""
for _py in python3 python; do
  if command -v "$_py" >/dev/null 2>&1; then
    cmd="$(printf '%s' "$stdin_data" | "$_py" -c "$EXTRACT_PY" 2>/dev/null || true)"
    break
  fi
done

# cmd may now contain several candidate lines (one per extracted string value).
# Pattern checks run against:
#   • $cmd  — parsed candidates (accurate, avoids false positives from JSON keys)
#   • $stdin_data  — raw text (fail-closed: catches any schema we didn't parse)
# A match in either source triggers a block.

# Helper: test both sources with a regex.
matches_either() {
  local pattern="$1"
  printf '%s\n' "$cmd"        | grep -qE "$pattern" && return 0
  printf '%s\n' "$stdin_data" | grep -qE "$pattern" && return 0
  return 1
}

# --- 1. Destructive rm -------------------------------------------------------
# rm with -r and -f flags in any combination (-rf, -fr, -rxf, etc.)
if matches_either '\brm\b.*-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*' || \
   matches_either '\brm\b.*-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*' || \
   printf '%s\n%s\n' "$cmd" "$stdin_data" | grep -qF 'rm -rf'; then
  block "rm -rf is not allowed. Use targeted deletes."
fi

# --- 2. Force push -----------------------------------------------------------
# git push … (--force | --force-with-lease | standalone -f)
# "-f" must appear as a separate token, not inside a branch name.
if matches_either '\bgit\b.*\bpush\b'; then
  if matches_either '(^|[[:space:]])(--force|--force-with-lease)([[:space:]]|$)' || \
     matches_either '(^|[[:space:]])-f([[:space:]]|$)'; then
    block "git push --force / --force-with-lease / -f is not allowed."
  fi
fi

# --- 3. Hard reset -----------------------------------------------------------
if matches_either '\bgit\b.*\breset\b.*--hard'; then
  block "git reset --hard is not allowed."
fi

# --- 4. git add of real .env files ------------------------------------------
# ALLOW: .env.example  .env.sample  .env.template  .env.dist  .env.defaults
# BLOCK: .env  .env.local  .env.production  .env.staging  .env.development  etc.
SAFE_ENV_SUFFIXES='example|sample|template|dist|defaults'

if matches_either '\bgit\b.*\badd\b.*\.env'; then
  # Collect every .env* token that appears and reject any that lack a safe suffix.
  blocked_token="$(printf '%s\n%s\n' "$cmd" "$stdin_data" \
    | grep -oE '\.env(\.[a-zA-Z0-9_-]+)?' \
    | grep -ivE "\.env\.($SAFE_ENV_SUFFIXES)$" \
    | head -1)"
  if [ -n "$blocked_token" ]; then
    block "git add of real .env files is not allowed — keep secrets out of version control. (.env.example and similar safe stubs are permitted.)"
  fi
fi

# --- 5. git add of model artifacts and artifacts/ dir -----------------------
if matches_either '\bgit\b.*\badd\b'; then
  if matches_either '\.(onnx|pt|pth|pkl|keras|ckpt)(\s|$|"|'"'"')' || \
     printf '%s\n%s\n' "$cmd" "$stdin_data" | grep -qE '\.(onnx|pt|pth|pkl|keras|ckpt)$'; then
    block "git add of model artifact files (*.onnx *.pt *.pth *.pkl *.keras *.ckpt) is not allowed. Reference artifacts by SHA256 instead."
  fi
  if matches_either '(^|[[:space:]])artifacts/'; then
    block "git add of the artifacts/ directory is not allowed."
  fi
fi

# --- all checks passed -------------------------------------------------------
exit 0
