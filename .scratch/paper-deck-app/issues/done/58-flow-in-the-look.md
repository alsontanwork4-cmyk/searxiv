# 58: Flow in the look

**What to build:** Flow, the full-screen one-deck-at-a-time mode, becomes a dark stage around the same white slide. It is the only place the app goes dark on its own; the slide itself does not change.

**Blocked by:** 52 (Text slides in the look); 53 (Evidence slides in the look)

**Status:** done

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] The stage is the dark ground from the design rules in both light and dark themes; the slide stays a white sheet in the light theme
- [x] Header (close, board number, music control), caption and action column match the reference on phone and desktop
- [x] "Swipe up for board NN" names the next board
- [x] Moving between decks, the music control and the keyboard shortcuts work as before
- [x] Reduced-motion preference is respected
- [x] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [x] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
