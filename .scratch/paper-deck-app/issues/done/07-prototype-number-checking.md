# 07: Prototype: number checking

**What to build:** Every number in a deck is tied to the passage of the paper it came from. Numbers that cannot be found in the paper are marked as suspicious, so a reviewer knows where to look hardest.

**Blocked by:** 05 (Prototype: one paper in, one deck out)

**Status:** done

**Spec reference:** 79, 80 (user story numbers unless stated)

- [x] For every number in a deck, the supporting passage from the paper is recorded as evidence
- [x] A number with no support in the paper is marked suspicious
- [x] A deck deliberately given a wrong number is caught
- [x] Evidence travels with the deck but is separate from its public content
- [x] Each deck gets a short report: numbers checked, numbers unsupported
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes

The [Adam evidence](../../prototype-review/1412.6980v9/evidence.json) and
[run report](../../prototype-review/1412.6980v9/run.json) cover 13 occurrences
in the original deck, with three flagged against the full v9 PDF. The offline
test changes 100 epochs to 4 epochs and checks that the verifier flags it even
though Figure 4 appears in the paper. This pass made zero live AI requests.
