# 44: Cost and failure controls

**What to build:** The owner sees what decks cost, a fault cannot run up a bill, and a missed day is noticed.

**Blocked by:** 42 (Scheduled weekday run)

**Status:** ready-for-agent

**Spec reference:** 94, 95, 96 (user story numbers unless stated)

- [ ] Cost is recorded per deck and shown with daily and monthly totals
- [ ] A spending limit stops the run when reached; decks already finished are still submitted and the stop is reported
- [ ] When a run fails, the owner is notified by a channel they choose when this ticket starts
- [ ] A day with no successful run is visible to the owner
- [ ] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
