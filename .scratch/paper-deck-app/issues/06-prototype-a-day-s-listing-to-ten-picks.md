# 06: Prototype: a day's listing to ten picks

**What to build:** Given a date, the pipeline fetches that weekday's AI listing from arXiv and chooses ten papers, recording why each was or was not chosen. This ticket proposes a first scoring method for the owner to judge in the prototype review.

**Blocked by:** 02 (Owner: accounts and credentials)

**Status:** ready-for-agent

**Spec reference:** 91, 92 (user story numbers unless stated)

- [ ] Given a weekday date, the full AI listing is fetched with each paper's metadata and licence
- [ ] Every paper gets a score with stated reasons, and is marked selected or not
- [ ] The number selected is a setting, ten by default
- [ ] The same listing always produces the same picks
- [ ] A weekend date reports that there is nothing new and does not fail
- [ ] arXiv's rate limit is respected
- [ ] The scoring method is written down in plain language for the owner's review
- [ ] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
