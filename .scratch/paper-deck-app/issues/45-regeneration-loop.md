# 45: Regeneration loop

**What to build:** When a reviewer sends a deck back with a note, a new version arrives in the queue.

**Blocked by:** 39 (Review actions); 42 (Scheduled weekday run)

**Status:** ready-for-agent

**Spec reference:** 82 (user story numbers unless stated)

- [ ] The pipeline picks up regeneration requests
- [ ] The new deck takes the reviewer's note into account and arrives in the queue linked to the earlier attempt
- [ ] Attempts per paper are limited
- [ ] Regeneration cost is counted against the spending limit
- [ ] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
