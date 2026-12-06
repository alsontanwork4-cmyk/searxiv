# 60: Library and Settings in the look

**What to build:** The reader's own pages match the design. Library shows what they have read, with how far they got. Settings groups its choices with clear switches and topic chips.

**Blocked by:** 55 (Today's session)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] Library tabs match the reference; the chosen tab is marked in yellow
- [x] "Recently read" rows show the board tile, the title, a progress bar and "Slide N of M" or "Finished", with when; finished boards use the pale tile
- [x] The note that likes and history stay on this device until sign-in appears for guests
- [x] Settings: theme choice, switches (white knob), followed topics as an ink outline with a tick, muted topics distinct from followed ones
- [x] The keyboard-shortcut list matches its reference screen
- [x] Works in the dark theme
- [x] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [x] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
