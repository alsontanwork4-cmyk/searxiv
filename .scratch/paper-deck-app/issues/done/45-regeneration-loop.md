# 45: Regeneration loop

**What to build:** When a reviewer sends a deck back with a note, a new version arrives in the queue.

**Blocked by:** 39 (Review actions); 42 (Scheduled weekday run)

**Status:** complete

**Spec reference:** 82 (user story numbers unless stated)

- [x] The pipeline picks up regeneration requests
- [x] The new deck takes the reviewer's note into account and arrives in the queue linked to the earlier attempt
- [x] Attempts per paper are limited
- [x] Regeneration cost is counted against the spending limit
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
