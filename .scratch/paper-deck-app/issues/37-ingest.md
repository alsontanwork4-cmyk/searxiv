# 37: Ingest

**What to build:** The pipeline hands a deck to the web app through one authenticated interface. A valid deck waits for review; nothing reaches readers until a reviewer approves it.

**Blocked by:** 03 (Walking skeleton)

**Status:** ready-for-agent

**Spec reference:** the ingest interface; decision 4 (user story numbers unless stated)

- [ ] The pipeline submits a deck with its evidence and cost
- [ ] A deck that passes the deck contract is stored as in review; one that fails is refused with reasons and nothing is stored
- [ ] A submission without the pipeline's credential is refused
- [ ] Submitting the same paper version twice does not create a duplicate
- [ ] Decks that are in review, rejected, awaiting regeneration or unpublished never appear in any reader response: feed, Explore, search, paper page or preview image
- [ ] The pipeline can report a run's outcome
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
