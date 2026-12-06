# 55: Today's session

**What to build:** A day's papers become one session of numbered boards. Each paper published on a day gets a board number (01 to 10) in that day's order. A strip of board tiles at the top of the feed on phone, and a panel in the side column on desktop, show which boards are read, which one the reader is on, and what comes next. Finishing the last board shows a closing screen instead of an endless feed.

**Blocked by:** 54 (Feed post in the look)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Every published paper has a board number for its day, stable across reloads and the same for every reader
- [ ] The strip shows the date, "N of 10 read", and one tile per board: unread tiles are solid topic colour, read tiles are pale, the current board has an ink outline
- [ ] The post header carries its board number, and tapping a tile goes to that board
- [ ] Read state comes from the reader's reading history and agrees everywhere it appears (strip, panel, post header, Library)
- [ ] The desktop panel shows the same session with "Next: board NN"
- [ ] After the last board: a "That is today's ten" screen with "10 of 10 read" and a short list of this week's most saved
- [ ] On a weekend or a day with no new papers, the feed says so and offers the last weekday's session
- [ ] A day with fewer than ten papers shows the real count
- [ ] The tile's look sits in one place so the quieter tile variant in the design reference can replace it without touching the screens
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
