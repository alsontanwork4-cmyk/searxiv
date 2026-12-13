# 09: Owner: prototype review

**What to build:** The owner, or a reviewer they trust, reads about ten prototype decks against their papers and decides whether the product is workable as specified. This gates the production pipeline.

**Blocked by:** 05 (Prototype: one paper in, one deck out); 06 (Prototype: a day's listing to ten picks); 07 (Prototype: number checking); 08 (Prototype: figures experiment)

**Status:** ready-for-human (only the owner can do this)

**Spec reference:** acceptance of the deck writer (user story numbers unless stated)

- [ ] Ten decks are checked against their papers and every error found is recorded
- [ ] The time taken per deck is recorded
- [x] Subscription usage is recorded per deck in tokens
- [x] Decision: whether reviewing ten decks every weekday is realistic, and the daily number if not
- [ ] Decision: which source figures come from
- [x] Decision: where the pipeline runs
- [ ] Decision: whether the selection scoring is accepted or what should change
- [x] The spec's open items are updated with the results

## Owner review materials

Open the [offline review index](../prototype-review/index.html) and use the
[review form](../prototype-review/review.md) to record errors, minutes and decisions.

The recorded 4 December 2026 listing produced ten decks. Both deck contract
checkers accepted all ten. The index shows 50 flagged number occurrences,
five credited arXiv HTML figures, five labelled illustrations and the 17
unselected papers tied at the cutoff. The pipeline recorded tokens and timings
per deck. The personal subscription has no configured per-token price, so the
dollar estimates are unavailable.

Commands run were `make setup`, `make prototype-review`, `make lint`,
`make typecheck` and `make test`. The live run made ten generation requests.
The repeat run made zero. Chromium opened the index and all ten deck pages
with their figures at phone width while offline. The exact-version offline
PDFs are ignored by Git. `make prototype-review` restores them if they are missing.

The owner or trusted reviewer now checks the decks against their papers,
records the time and errors, makes the four decisions and updates the spec's
open items.

## AI review, 8 December 2026

Ten AI reviewers (Claude Opus 5.5, one per deck) read each whole paper against its deck.
Each wrote an `ai-review.md` in its deck folder, and the totals are in the
[review form](../prototype-review/review.md). The result was no wrong numbers, 16 minor
framing errors and 19 wording issues. One minor error, on the TraceWitness limitations slide,
may be serious. All 50 number-check flags were false alarms. The arXiv pages of the five
papers whose figures are reused showed CC BY 4.0 on that date.

These checks were performed by AI. Human review time is unmeasured.

## Release update, 13 December 2026

The owner chose ten picks per weekday on Ubuntu. The [private review queue](https://searxiv.searxiv.workers.dev/review) contains a new GPT-6.3 Astra batch from the same papers. The [review summary](../../../docs/prototype-review.md) records both AI passes. Token counts are recorded under the subscription. Human review time and final scoring and source choices remain open.
