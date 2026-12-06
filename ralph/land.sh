#!/usr/bin/env bash
# Show a finished pass's report, run the merge gate, and push main if it merged.
# Usage: ralph/land.sh <two-digit issue number>
set -uo pipefail
nn="${1:?usage: ralph/land.sh <NN>}"
root="$(git rev-parse --show-toplevel)"; cd "$root"
wt="$(ls -d "$root/.claude/worktrees/issue-$nn"-* | head -1)"
slug="$(basename "$wt")"; slug="${slug#issue-}"
echo "--- final message:"; tail -c 1100 "ralph/logs/$slug.last.md"; echo
echo "--- branch head: $(git -C "$wt" log --oneline -1)"
echo "--- uncommitted: $(git -C "$wt" status --short | wc -l | tr -d ' ') files"
ralph/integrate.sh "$nn" > "ralph/logs/integrate-$nn.log" 2>&1; code=$?
echo "--- integrate exit: $code"
grep -nE "^ℹ (tests|pass|fail)|Ran [0-9]+ tests|^OK|MERGED|CONFLICT|CHECKS|not clean|uncommitted|secret|rror" "ralph/logs/integrate-$nn.log" | tail -14
if [ "$code" -eq 0 ]; then git push -q origin main; git status -sb | head -1; fi
exit "$code"
