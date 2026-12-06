# 39: Review actions

**What to build:** Beyond approving, a reviewer can fix, send back, reject or pull a deck, and every action is recorded.

**Blocked by:** 38 (Review queue and approval)

**Status:** ready-for-agent

**Spec reference:** 81, 82, 83, 87, 89 (user story numbers unless stated)

- [ ] A slide's text can be edited; the edited deck must still pass the deck contract
- [ ] A deck can be sent back for regeneration with a note
- [ ] A deck can be rejected with a reason
- [ ] A published deck can be unpublished and disappears from every reader response at once, cached copies and preview images included
- [ ] Every action is recorded with who, when and any note, and a deck's history can be viewed
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
