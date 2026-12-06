# 53: Evidence slides in the look

**What to build:** The three slides that carry the paper's evidence (figure, equation, results table) match the design. Each may highlight one part in the topic colour: the part of the figure being explained, the terms of the equation the paper introduces, the proposed method's row in the table.

**Blocked by:** 51 (Figure-first cover)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Figure slide: the figure sits in a quiet well with its reference and caption; an illustration is labelled as one and a paper figure shows its attribution
- [ ] The zoom control is outlined, not solid, and opens the enlarged view styled as in the reference; zoom still works by keyboard
- [ ] Equation slide: the equation is in ink with only the legend's highlighted terms in the topic colour; the legend and the plain-words intuition sit below it
- [ ] Results table: the proposed method's row has a faint topic wash, its improvement shows as a small badge, and column direction (higher or lower is better) is readable
- [ ] The results table fits inside the sheet at 360 and 390 px wide without sideways scrolling for a four-column table
- [ ] Phone type minimums are kept (small print 12 px, body 13 px; lettering inside a figure at least 12 px)
- [ ] All three work in the dark theme, where the highlight still meets AA contrast
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
