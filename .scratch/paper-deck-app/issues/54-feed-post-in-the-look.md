# 54: Feed post in the look

**What to build:** The feed reads as a column of posts, each a white deck sheet on the grey ground with a quiet header above it and one row of actions below it. The feed tabs and the sort and filter control match the design.

**Blocked by:** 51 (Figure-first cover)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Post header: the publishing lab or affiliation, a "Code" chip when code is linked, the byline with topic, and the more button
- [ ] Action row: like, comment, share, the slide counter, and save at the far end, as line icons with accessible names
- [ ] Caption below the actions: like count, the deck summary clamped with a "more" control, and the comment count
- [ ] Feed tabs (For you, Trending, Fresh, Topics): the chosen tab is marked in yellow; the filter control sits at the end of the row
- [ ] On desktop the post column is centred at a fixed reading width with the side rail beside it
- [ ] Liking by double-tap and every existing feed behaviour still work
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
