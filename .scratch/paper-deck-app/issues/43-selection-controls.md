# 43: Selection controls

**What to build:** The owner sets how many papers are selected per day and can see why each paper was or was not picked.

**Blocked by:** 42 (Scheduled weekday run)

**Status:** ready-for-agent

**Spec reference:** 91, 92 (user story numbers unless stated)

- [ ] The number of papers per day is a setting and takes effect on the next run
- [ ] For each day, the owner can see every listed paper's score, reasons and whether it was selected
- [ ] The view is available only to the owner and reviewers
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
