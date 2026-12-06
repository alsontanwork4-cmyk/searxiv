# 60: Library and Settings in the look

**What to build:** The reader's own pages match the design. Library shows what they have read, with how far they got. Settings groups its choices with clear switches and topic chips.

**Blocked by:** 55 (Today's session)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Library tabs match the reference; the chosen tab is marked in yellow
- [ ] "Recently read" rows show the board tile, the title, a progress bar and "Slide N of M" or "Finished", with when; finished boards use the pale tile
- [ ] The note that likes and history stay on this device until sign-in appears for guests
- [ ] Settings: theme choice, switches (white knob), followed topics as an ink outline with a tick, muted topics distinct from followed ones
- [ ] The keyboard-shortcut list matches its reference screen
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
