# 61: Later screens in the look

**What to build:** The screens whose features are not built yet take the same look once those features exist: the sign-in sheet, collections, slide and deck download, "Most saved this week", the reviewer's screens and the owner's usage screen. The owner's run and cost screen waits for issue 44 and is issue 62.

**Blocked by:** 50 (The look in the reader shell); 31 (Google sign-in); 32 (Save and library); 33 (Collections); 35 (Slide and deck download); 38 (Review queue and approval); 39 (Review actions)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Sign-in sheet matches the reference
- [ ] Collections: the collection tiles show a mosaic of each saved deck's figure
- [ ] Download controls sit in the Share sheet as in the reference
- [ ] "Most saved this week" matches the reference
- [ ] Review queue and deck review: slide thumbnails are plain sheets; the passage being checked is marked in yellow beside the source text
- [ ] The owner's usage screen takes the look of the reference's operations screen (same page frame, type and table style)
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
