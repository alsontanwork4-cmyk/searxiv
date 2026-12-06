# 37: Ingest

**What to build:** The pipeline hands a deck to the web app through one authenticated interface. A valid deck waits for review; nothing reaches readers until a reviewer approves it.

**Blocked by:** 03 (Walking skeleton)

**Status:** complete

**Spec reference:** the ingest interface; decision 4 (user story numbers unless stated)

- [x] The pipeline submits a deck with its evidence and cost
- [x] A deck that passes the deck contract is stored as in review; one that fails is refused with reasons and nothing is stored
- [x] A submission without the pipeline's credential is refused
- [x] Submitting the same paper version twice does not create a duplicate
- [x] Decks that are in review, rejected, awaiting regeneration or unpublished never appear in any reader response: feed, Explore, search, paper page or preview image
- [x] The pipeline can report a run's outcome
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
