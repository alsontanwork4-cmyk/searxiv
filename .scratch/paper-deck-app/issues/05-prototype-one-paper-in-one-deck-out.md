# 05: Prototype: one paper in, one deck out

**What to build:** Given one arXiv id, the pipeline fetches the paper's metadata and text, has the AI write a deck, and produces a deck that passes the deck contract, plus a plain page that renders it for reading. Text-based slide types only; figure slides come from the figures experiment. This is a prototype in the planned pipeline language and may be reshaped after the owner's review.

**Blocked by:** 01 (Deck contract); 02 (Owner: accounts and credentials)

**Status:** ready-for-agent

**Spec reference:** 20, 90 (user story numbers unless stated)

- [ ] Given an arXiv id, a deck that passes the deck contract comes out
- [ ] arXiv is called no faster than once every three seconds, on one connection, with a generic client name
- [ ] The writing model is set by configuration, not fixed in code
- [ ] Every deck has a limitations slide
- [ ] The run records what the AI cost for that deck
- [ ] The deck renders as a readable page a person can compare with the paper
- [ ] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
