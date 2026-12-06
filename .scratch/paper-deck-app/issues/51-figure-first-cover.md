# 51: Figure-first cover

**What to build:** The first slide of every deck becomes the paper's first page: a plain white sheet with the paper's own title, its authors, one figure, a credit line saying where the figure comes from, and the claim in one sentence. Nothing on it competes with the paper: no colour field, no decorative art, no giant number.

A cover has no figure in the deck format today, so this ticket adds one, with the same source rules a figure slide already follows (a figure from the paper carries its licence and attribution; anything else is labelled an illustration).

**Blocked by:** 50 (The look in the reader shell)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] The deck format gains a cover figure (image, aspect ratio, source); a deck whose cover has no figure is rejected with a reason
- [ ] The sample decks and the locally seeded decks carry a cover figure and still pass the contract checks in both languages
- [ ] The cover shows, in order: progress segments, wordmark and slide counter, the paper's original title, the byline (authors, affiliation, venue), the figure in a quiet well, the credit line, the claim, then the arXiv id and a small topic square with slide count and reading time
- [ ] An illustration is credited as "Illustration by searxiv. Not a figure from the paper."; a paper figure shows its attribution
- [ ] The kicker and hero stat are no longer shown on the cover (they stay in the deck format for search and link previews)
- [ ] Long titles step down in size and never overflow the sheet; the credit line never leaves a single word alone on a line
- [ ] At phone width small print is at least 12 px and body text at least 13 px
- [ ] The sheet keeps its 4:5 shape at every width and works in the dark theme
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
