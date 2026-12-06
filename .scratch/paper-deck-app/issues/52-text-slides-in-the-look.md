# 52: Text slides in the look

**What to build:** The four slides that are mostly words (contrast, steps, limitations, outro) match the design: the same plain sheet as the cover, a serif heading, ink text, and no coloured boxes.

**Blocked by:** 51 (Figure-first cover)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Contrast slide: the two sides read as before and after, the callout is neutral (a faint ink wash with an ink border) and the takeaway line is in ink
- [ ] Steps slide: step numerals are in ink and smaller than the heading
- [ ] Limitations slide: caveats as a plain list; "best used when" closes the slide as one ruled sentence with no label above it
- [ ] Outro slide: takeaways, links as quiet pills, and the BibTeX block with a copy control
- [ ] Every slide carries the progress segments, wordmark and counter in the same place as the cover
- [ ] Nothing overflows the sheet at 360, 390 and 520 px wide, with the phone type minimums kept (small print 12 px, body 13 px)
- [ ] All four work in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
