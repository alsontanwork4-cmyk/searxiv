# 44: Cost and failure controls

**What to build:** The owner sees what decks cost, a fault cannot run up a bill, and a missed day is noticed.

**Blocked by:** 42 (Scheduled weekday run)

**Status:** ready-for-agent

**Spec reference:** 94, 95, 96 (user story numbers unless stated)

- [x] Cost is recorded per deck and shown with daily and monthly totals
- [x] A spending limit stops the run when reached; decks already finished are still submitted and the stop is reported
- [ ] When a run fails, the owner is notified by a channel they choose when this ticket starts
- [x] A day with no successful run is visible to the owner
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes

## Release update, 13 December 2026

The owner chose GitHub Actions failure notifications. The GitHub workflow checks for a successful Ubuntu run at 15:23 Malaysia time and fails if none is recorded. Delivery to the owner has not been verified.
