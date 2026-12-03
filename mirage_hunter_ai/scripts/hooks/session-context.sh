#!/usr/bin/env bash
# SessionStart — print workspace context for the agent.
# Output goes to stdout and is injected into the agent's context.

set -uo pipefail

# --- git branch --------------------------------------------------------------

branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '(unknown)')"
printf '## Session context\n\n'
printf '**Branch:** %s\n\n' "$branch"

# --- git status --------------------------------------------------------------

printf '**Working-tree status** (up to 20 lines):\n```\n'
git status -s 2>/dev/null | head -20 || true
printf '```\n\n'

# --- unchecked spec tasks ----------------------------------------------------

printf '**Open spec tasks** (up to 15 unchecked items):\n'

found=0
# Glob: .kiro/specs/*/tasks.md
for tasks_file in .kiro/specs/*/tasks.md; do
  [ -f "$tasks_file" ] || continue
  # Extract spec name from path: .kiro/specs/<name>/tasks.md
  spec_name="${tasks_file#.kiro/specs/}"
  spec_name="${spec_name%/tasks.md}"
  while IFS= read -r line; do
    if [ $found -ge 15 ]; then
      break 2
    fi
    printf '  [%s] %s\n' "$spec_name" "$line"
    found=$((found + 1))
  done < <(grep -F '- [ ]' "$tasks_file" 2>/dev/null || true)
done

if [ "$found" -eq 0 ]; then
  printf '  (none found)\n'
fi

printf '\n'
exit 0
