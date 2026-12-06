#!/usr/bin/env bash
# Run one Ralph pass on one DESIGN issue (49 onward), in that issue's own worktree, with a fresh
# Codex process. Same as ralph/issue.sh, with the design prompt, extra-high reasoning, and the
# pass's screenshots moved out of the worktree for the orchestrator to check before merging.
# Usage: ralph/design-issue.sh <two-digit issue number> ["extra note for this pass"]
set -euo pipefail

nn="${1:?usage: ralph/design-issue.sh <NN> [note]}"
note="${2:-}"
root="$(git rev-parse --show-toplevel)"
cd "$root"
[ "$(git rev-parse --git-dir)" = ".git" ] || { echo "run from the main checkout"; exit 1; }

issues=".scratch/paper-deck-app/issues"
file="$(ls "$issues/$nn"-*.md 2>/dev/null | head -1 || true)"
slug="$(basename "${file:-$(ls "$issues/done/$nn"-*.md | head -1)}" .md)"
wt="$root/.claude/worktrees/issue-$slug"
branch="issue/$slug"

if [ ! -d "$wt" ]; then
  [ -n "$file" ] || { echo "issue $nn is already done on main"; exit 1; }
  git worktree add -q "$wt" -b "$branch" main
fi

mkdir -p ralph/logs
in_wt="$(ls "$wt/$issues/$nn"-*.md "$wt/$issues/done/$nn"-*.md 2>/dev/null | head -1 || true)"
[ -n "$in_wt" ] || { echo "no issue file for $nn in the worktree"; exit 1; }
commits="$(git -C "$wt" log -n 10 --format='%h %ad %s' --date=short)"
prompt="$(cat ralph/prompt-design.md)"

# Codex runs sandboxed: it may write only to this issue's worktree, the repository's git
# directory (needed to commit from a worktree) and a shared download cache.
cache="$root/.claude/cache"
mkdir -p "$cache/npm" "$cache/uv" "$cache/playwright" "$cache/bun"
export npm_config_cache="$cache/npm" UV_CACHE_DIR="$cache/uv" \
  PLAYWRIGHT_BROWSERS_PATH="$cache/playwright" BUN_INSTALL_CACHE_DIR="$cache/bun"

timeout -k 30 "${RALPH_TIMEOUT:-10800}" codex exec \
  -m "${RALPH_MODEL:-gpt-6.2-sol}" \
  -c 'model_reasoning_effort="xhigh"' \
  -c 'service_tier="fast"' \
  --sandbox workspace-write \
  -c 'sandbox_workspace_write.network_access=true' \
  --add-dir "$root/.git" \
  --add-dir "$cache" \
  -C "$wt" \
  -o "$root/ralph/logs/$slug.last.md" \
  "ISSUE FILE: ${in_wt#"$wt"/}

$(cat "$in_wt")

${note:+NOTE FROM THE ORCHESTRATOR FOR THIS PASS: $note

}RECENT COMMITS ON THIS BRANCH:
$commits

$prompt" > "ralph/logs/$slug.log" 2>&1 || echo "codex exited with $? for issue $nn" >> "ralph/logs/$slug.log"

# Screenshots are evidence for the orchestrator, not part of the change.
if [ -d "$wt/.ralph-shots" ]; then
  rm -rf "ralph/logs/shots/$slug"; mkdir -p ralph/logs/shots
  mv "$wt/.ralph-shots" "ralph/logs/shots/$slug"
  echo "screenshots: ralph/logs/shots/$slug ($(ls "ralph/logs/shots/$slug" | wc -l | tr -d ' ') files)"
fi

# Codex cannot write git's data from inside its sandbox, so the commit is made here.
msg="$wt/.ralph-commit-message"
if [ -f "$msg" ]; then
  body="$(cat "$msg")"; rm -f "$msg"
  if [ -n "$(git -C "$wt" status --porcelain)" ]; then
    git -C "$wt" add -A
    git -C "$wt" commit -q -m "$body"
    echo "committed $(git -C "$wt" rev-parse --short HEAD) on $branch"
  fi
elif [ -n "$(git -C "$wt" status --porcelain)" ]; then
  echo "WARNING: changes left in the worktree with no commit message; nothing committed"
fi

echo "=== issue $nn ($slug) pass finished"
tail -c 1500 "ralph/logs/$slug.last.md" 2>/dev/null || echo "(no final message; see ralph/logs/$slug.log)"
