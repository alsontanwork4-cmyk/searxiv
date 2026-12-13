# 47: Add papers by id

**What to build:** The owner adds specific well-known papers so the site launches with a full catalogue.

**Blocked by:** 42 (Scheduled weekday run)

**Status:** complete

**Spec reference:** 97 (user story numbers unless stated)

- [x] Given a list of arXiv ids, the pipeline writes a deck for each and submits them for review
- [x] These papers are marked as classics
- [x] A paper already present is skipped
- [x] Their cost counts against the spending limit
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
