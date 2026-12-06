#!/usr/bin/env bash
# Verify a finished issue branch against the latest main, then merge it into main.
# Usage: ralph/integrate.sh <two-digit issue number>
# Exit codes: 2 merge conflict with main, 3 worktree not clean, 4 checks failed,
#             5 issue file not moved to done/, 6 possible secret in the change.
set -euo pipefail

nn="${1:?usage: ralph/integrate.sh <NN>}"
root="$(git rev-parse --show-toplevel)"
cd "$root"
issues=".scratch/paper-deck-app/issues"
wt="$(ls -d "$root/.claude/worktrees/issue-$nn"-* | head -1)"
slug="$(basename "$wt")"; slug="${slug#issue-}"
branch="issue/$slug"

[ "$(git branch --show-current)" = "main" ] || { echo "main checkout is not on main"; exit 1; }
# Untracked files in the main checkout belong to someone else's work and are left alone.
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "main checkout has uncommitted changes to tracked files"; git status --short --untracked-files=no | head; exit 1; }
[ -z "$(git -C "$wt" status --porcelain)" ] || { echo "worktree has uncommitted changes"; git -C "$wt" status --short | head; exit 3; }

git -C "$wt" merge -q --no-edit main || { git -C "$wt" merge --abort; echo "CONFLICT with main"; exit 2; }
[ -f "$wt/$issues/done/$slug.md" ] || { echo "issue file not in done/"; exit 5; }

if git diff main..."$branch" | grep -E '^\+' | grep -nE 'AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|/Users/[a-z]'; then
  echo "possible secret or local path in the change"; exit 6
fi

( cd "$wt" && make setup >/dev/null 2>&1 && make lint && make typecheck && make test ) || { echo "CHECKS FAILED"; exit 4; }

title="$(sed -n '1s/^# [0-9]*: //p' "$wt/$issues/done/$slug.md")"
git merge -q --no-ff "$branch" -m "Merge issue #$((10#$nn)): $title

Closes #$((10#$nn))

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
git worktree remove "$wt"
git branch -q -d "$branch"
echo "MERGED issue $nn into main at $(git rev-parse --short HEAD)"
