#!/usr/bin/env bash
# Run one design pass where a person can watch it, for example in an Orca terminal tab:
# starts ralph/design-issue.sh and follows the Codex log on screen until the pass ends.
# Usage: ralph/watch-issue.sh <two-digit issue number> ["extra note for this pass"]
set -uo pipefail
nn="${1:?usage: ralph/watch-issue.sh <NN> [note]}"
cd "$(git rev-parse --show-toplevel)"
issues=".scratch/paper-deck-app/issues"
slug="$(basename "$(ls "$issues/$nn"-*.md "$issues/done/$nn"-*.md 2>/dev/null | head -1)" .md)"
mkdir -p ralph/logs
rm -f "ralph/logs/watch-$nn.done"
: > "ralph/logs/$slug.log"
ralph/design-issue.sh "$@" > "ralph/logs/watch-$nn.out" 2>&1 &
pass=$!
tail -n +1 -F "ralph/logs/$slug.log" &
follow=$!
wait "$pass"; code=$?
kill "$follow" 2>/dev/null
echo; echo "================ pass for issue $nn ended (exit $code)"
cat "ralph/logs/watch-$nn.out"
echo "$code" > "ralph/logs/watch-$nn.done"
