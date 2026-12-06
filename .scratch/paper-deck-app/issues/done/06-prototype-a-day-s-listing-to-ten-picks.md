# 06: Prototype: a day's listing to ten picks

**What to build:** Given a date, the pipeline fetches that weekday's AI listing from arXiv and chooses ten papers, recording why each was or was not chosen. This ticket proposes a first scoring method for the owner to judge in the prototype review.

**Blocked by:** 02 (Owner: accounts and credentials)

**Status:** complete

**Spec reference:** 91, 92 (user story numbers unless stated)

- [x] Given a weekday date, the full AI listing is fetched with each paper's metadata and licence
- [x] Every paper gets a score with stated reasons, and is marked selected or not
- [x] The number selected is a setting, ten by default
- [x] The same listing always produces the same picks
- [x] A weekend date reports that there is nothing new and does not fail
- [x] arXiv's rate limit is respected
- [x] The scoring method is written down in plain language for the owner's review
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes

Verified against the live 4 December 2026 `cs.AI` listing. It contained 285 new
and cross-listed papers with 285 licences and ten picks. The offline replay
uses the recorded listing and metadata, with zero AI calls. Live fetches use
arXiv's recent listing window. See [the scoring method](../../../../docs/selection-prototype.md).
