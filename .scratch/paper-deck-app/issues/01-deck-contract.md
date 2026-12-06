# 01: Deck contract

**What to build:** One shared, machine-checkable definition of a valid deck, used by both the pipeline and the web app. Given any candidate deck, a checker says whether it is valid and, if not, exactly why. It covers the eight slide types and their fields, the rule that a deck opens with a cover and closes with an outro, slide numbering from 1, the schema version, the paper and paper version the deck belongs to, and the source field on figure slides (from the paper, with licence and attribution, or an illustration).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Spec reference:** decision 3; the deck contract section (user story numbers unless stated)

- [ ] A deck containing all eight slide types, as the spec describes them, passes the checker
- [ ] A deck missing its cover or its outro is refused with a message naming the problem
- [ ] A figure slide with no source, or a paper figure with no licence and attribution, is refused
- [ ] Slides that are not numbered consecutively from 1 are refused
- [ ] Sample decks exist for other tickets' tests: at least one valid deck covering all eight slide types, and several invalid ones each breaking one rule
- [ ] The pipeline and the web app are in different languages: one definition is the source of truth, and both checkers are shown to give the same verdict on every sample deck
- [ ] Tests pass with one command
