# 07: Prototype: number checking

**What to build:** Every number in a deck is tied to the passage of the paper it came from. Numbers that cannot be found in the paper are marked as suspicious, so a reviewer knows where to look hardest.

**Blocked by:** 05 (Prototype: one paper in, one deck out)

**Status:** ready-for-agent

**Spec reference:** 79, 80 (user story numbers unless stated)

- [ ] For every number in a deck, the supporting passage from the paper is recorded as evidence
- [ ] A number with no support in the paper is marked suspicious
- [ ] A deck deliberately given a wrong number is caught
- [ ] Evidence travels with the deck but is separate from its public content
- [ ] Each deck gets a short report: numbers checked, numbers unsupported
- [ ] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes
