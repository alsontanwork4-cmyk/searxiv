# 05: Prototype: one paper in, one deck out

**What to build:** Given one arXiv id, the pipeline fetches the paper's metadata and text, has the AI write a deck, and produces a deck that passes the deck contract, plus a plain page that renders it for reading. Text-based slide types only; figure slides come from the figures experiment. This is a prototype in the planned pipeline language and may be reshaped after the owner's review.

**Blocked by:** 01 (Deck contract); 02 (Owner: accounts and credentials)

**Status:** done

**Spec reference:** 20, 90 (user story numbers unless stated)

- [x] Given an arXiv id, a deck that passes the deck contract comes out
- [x] arXiv is called no faster than once every three seconds, on one connection, with a generic client name
- [x] The writing model is set by configuration, not fixed in code
- [x] Every deck has a limitations slide
- [x] The run records what the AI cost for that deck
- [x] The deck renders as a readable page a person can compare with the paper
- [x] A test replays a recorded arXiv listing or paper and recorded AI responses, needs no network, and passes

The live review deck is for Adam (arXiv 1412.6980v9). Open the
[review page](../../prototype-review/1412.6980v9/index.html) and compare it with
the linked paper. The single AI request used 14,002 input tokens and 1,237
output tokens. The USD cost is unknown because no price is configured.
