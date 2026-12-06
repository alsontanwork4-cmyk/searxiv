# 38: Review queue and approval

**What to build:** A reviewer sees the decks awaiting approval, checks one against its paper with the evidence beside it, and approving it publishes it.

**Blocked by:** 12 (Slide renderer, part 2: equation, results and figure slides); 31 (Google sign-in); 37 (Ingest)

**Status:** ready-for-agent

**Spec reference:** 77, 78, 79, 80, 84, 100 (user story numbers unless stated)

- [ ] Reviewer screens require sign-in by an account on the owner's allow-list; anyone else gets not-found, and nothing public links to them
- [ ] The queue lists decks in review, oldest first
- [ ] A deck is shown beside its paper's abstract and source link
- [ ] Each number shows the passage it came from, and suspicious ones are marked
- [ ] Approving publishes the deck and it appears in the feed
- [ ] The approval is recorded with who and when
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
