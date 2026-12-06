#!/usr/bin/env bash
# Verify a finished issue branch against the latest main, then merge it into main.
# Usage: ralph/integrate.sh <two-digit issue number>
# Exit codes: 2 merge conflict with main, 3 worktree not clean, 4 checks failed,
#             5 issue file not moved to done/, 6 possible secret in the change,
#             7 main moved while the checks ran (run again), 8 another merge held the lock too long.
# RALPH_KEEP_OPEN=1 merges work on an issue that is not finished (an owner's issue, say):
# the issue file stays where it is and the merge does not close the issue.
# Only one merge runs at a time across every session that shares this checkout.
set -euo pipefail

nn="${1:?usage: ralph/integrate.sh <NN>}"
root="$(git rev-parse --show-toplevel)"
cd "$root"
issues=".scratch/paper-deck-app/issues"
wt="$(ls -d "$root/.claude/worktrees/issue-$nn"-* | head -1)"
slug="$(basename "$wt")"; slug="${slug#issue-}"
branch="issue/$slug"

# One merge at a time: the lock is a folder inside git's own data, shared by every worktree.
lock="$(git rev-parse --git-common-dir)/ralph-integrate.lock"
waited=0
until mkdir "$lock" 2>/dev/null; do
  holder="$(cat "$lock/pid" 2>/dev/null || true)"
  if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$lock"; continue; fi
  [ "$waited" -lt 2400 ] || { echo "another merge has held the lock for 40 minutes (process ${holder:-unknown})"; exit 8; }
  sleep 10; waited=$((waited + 10))
done
echo "$$" > "$lock/pid"
trap 'rm -rf "$lock"' EXIT

[ "$(git branch --show-current)" = "main" ] || { echo "main checkout is not on main"; exit 1; }
# Untracked files in the main checkout belong to someone else's work and are left alone.
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "main checkout has uncommitted changes to tracked files"; git status --short --untracked-files=no | head; exit 1; }
[ -z "$(git -C "$wt" status --porcelain)" ] || { echo "worktree has uncommitted changes"; git -C "$wt" status --short | head; exit 3; }

base="$(git rev-parse main)"
git -C "$wt" merge -q --no-edit main || { git -C "$wt" merge --abort; echo "CONFLICT with main"; exit 2; }
if [ "${RALPH_KEEP_OPEN:-}" = 1 ]; then
  issue_file="$wt/$issues/$slug.md"
  [ -f "$issue_file" ] || { echo "RALPH_KEEP_OPEN is set but the issue file is not in the open folder"; exit 5; }
else
  issue_file="$wt/$issues/done/$slug.md"
  [ -f "$issue_file" ] || { echo "issue file not in done/"; exit 5; }
fi

if git diff main..."$branch" | grep -E '^\+' | grep -nE 'AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|GOCSPX-[A-Za-z0-9_-]{10,}|/Users/[a-z]'; then
  echo "possible secret or local path in the change"; exit 6
fi

( cd "$wt" && make setup >/dev/null 2>&1 && make lint && make typecheck && make test ) || { echo "CHECKS FAILED"; exit 4; }

# Someone may have committed straight to main while the checks ran: what was checked is then stale.
[ "$(git rev-parse main)" = "$base" ] || { echo "MAIN MOVED during the checks; run again"; exit 7; }

title="$(sed -n '1s/^# [0-9]*: //p' "$issue_file")"
if [ "${RALPH_KEEP_OPEN:-}" = 1 ]; then
  subject="Merge work towards issue #$((10#$nn)): $title"; trailer="Issue #$((10#$nn)) stays open."
else
  subject="Merge issue #$((10#$nn)): $title"; trailer="Closes #$((10#$nn))"
fi
git merge -q --no-ff "$branch" -m "$subject

$trailer

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" || { git merge --abort; echo "CONFLICT with main at the final merge; main left untouched"; exit 2; }
git worktree remove "$wt"
git branch -q -d "$branch"
echo "MERGED issue $nn into main at $(git rev-parse --short HEAD)"
