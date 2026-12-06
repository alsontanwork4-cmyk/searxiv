# 56: Explore in the look

**What to build:** Explore becomes a search field, a row of topic chips, and a grid of tiles. A tile is a small cover: the paper's title above a thumbnail of its figure. Search results use the same grid.

**Blocked by:** 51 (Figure-first cover)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] Tiles show the title (up to four lines) above the figure thumbnail, with no lettering shrunk below reading size; tapping opens the paper
- [x] Topic chips carry a small square in the topic colour; the chosen chip is marked in yellow
- [x] The grid is two columns on phone and wider on desktop, as in the reference
- [x] Search: the field, the result count, the no-results message and the cleared state match the reference
- [x] Works in the dark theme
- [x] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [x] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
