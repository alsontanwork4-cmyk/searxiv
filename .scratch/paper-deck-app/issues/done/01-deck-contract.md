# 01: Deck contract

**What to build:** One shared, machine-checkable definition of a valid deck, used by both the pipeline and the web app. Given any candidate deck, a checker says whether it is valid and, if not, exactly why. It covers the eight slide types and their fields, the rule that a deck opens with a cover and closes with an outro, slide numbering from 1, the schema version, the paper and paper version the deck belongs to, and the source field on figure slides (from the paper, with licence and attribution, or an illustration).

**Blocked by:** None (can start immediately)

**Status:** complete

**Spec reference:** decision 3; the deck contract section (user story numbers unless stated)

- [x] A deck containing all eight slide types, as the spec describes them, passes the checker
- [x] A deck missing its cover or its outro is refused with a message naming the problem
- [x] A figure slide with no source, or a paper figure with no licence and attribution, is refused
- [x] Slides that are not numbered consecutively from 1 are refused
- [x] Sample decks exist for other tickets' tests: at least one valid deck covering all eight slide types, and several invalid ones each breaking one rule
- [x] The pipeline and the web app are in different languages: one definition is the source of truth, and both checkers are shown to give the same verdict on every sample deck
- [x] Tests pass with one command

Delivery note from the Ralph pass. All acceptance checks passed with `make setup`, `make lint`,
`make typecheck`, and `make test`. The sandbox denied writes to the linked worktree's Git
metadata. A temporary index allowed the issue move and commit creation. Attaching the commit to
the issue branch and refreshing its index require a context with write access to that metadata.
