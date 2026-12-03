#!/usr/bin/env bash
# AgentStop — append a one-line journal entry to docs/kiro-journal.md.
# Never fails: always exits 0.

set -uo pipefail

JOURNAL="docs/kiro-journal.md"

# --- ensure journal file exists ----------------------------------------------

if [ ! -f "$JOURNAL" ]; then
  mkdir -p docs
  cat >"$JOURNAL" <<'EOF'
# Kiro Journal

Automated log of agent turns. Each line: ISO timestamp, branch, and diff stat.

| Timestamp | Branch | Diff stat |
|-----------|--------|-----------|
EOF
fi

# --- gather fields -----------------------------------------------------------

timestamp="$(date -u '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || echo 'unknown-time')"
branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'unknown-branch')"
diff_stat="$(git diff --stat 2>/dev/null | tail -1 || true)"
diff_stat="${diff_stat:-no changes}"

# --- append entry ------------------------------------------------------------

printf '| %s | %s | %s |\n' \
  "$timestamp" \
  "$branch" \
  "$diff_stat" \
  >>"$JOURNAL" 2>/dev/null || true

exit 0
