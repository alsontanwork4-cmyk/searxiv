#!/usr/bin/env bash
# Live view of the Codex passes the Ralph loop is running. Read-only.
# Usage: ralph/watch.sh [seconds between refreshes, default 5]
root="$(cd "$(dirname "$0")/.." && pwd)"
every="${1:-5}"

render() {
  local seen="" found=0 pid slug log
  printf 'searxiv: Codex passes running   %s\n\n' "$(date '+%H:%M:%S')"
  for pid in $(pgrep -f 'codex exec' 2>/dev/null); do
    slug="$(ps -o args= -p "$pid" 2>/dev/null | head -c 4000 | grep -oE 'worktrees/issue-[0-9]+-[a-z0-9-]+' | head -1)"
    [ -n "$slug" ] || continue
    slug="${slug#worktrees/issue-}"
    if printf '%s\n' "$seen" | grep -qx -- "$slug"; then continue; fi
    seen="$seen
$slug"
    found=1
    printf '#%s   running %s\n' "$slug" "$(ps -o etime= -p "$pid" 2>/dev/null | tr -d ' ')"
    log="$root/ralph/logs/$slug.log"
    if [ -f "$log" ]; then
      tail -c 8000 "$log" | LC_ALL=C sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' | LC_ALL=C grep -vE '^[[:space:]]*$|^hook: |^[[:space:]]*[{}][[:space:]]*$' | tail -4 | cut -c1-150 | sed 's/^/    /'
    else
      printf '    (no log found for this pass)\n'
    fi
    printf '\n'
  done
  [ "$found" = 1 ] || printf 'No pass is running right now.\n\n'
  printf 'Last merges on main:\n'
  git -C "$root" log --oneline -4 main 2>/dev/null | cut -c1-90 | sed 's/^/    /'
}

while true; do
  out="$(render)"
  clear
  printf '%s\n' "$out"
  sleep "$every"
done
