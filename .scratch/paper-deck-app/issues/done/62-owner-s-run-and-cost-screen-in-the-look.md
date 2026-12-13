# 62: Owner's run and cost screen in the look

**What to build:** The owner's screen for pipeline runs, cost and failures matches the design's "Pipeline and cost" drawing. Split out of issue 61, because the screen does not exist until issue 44 builds it.

**Blocked by:** 44 (Cost and failure controls); 61 (Later screens in the look)

**Status:** complete

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] The owner's run and cost screen matches the `Pipeline` reference drawing
- [x] Works in the dark theme
- [x] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [x] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
