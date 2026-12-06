# 57: Paper page in the look

**What to build:** Opening one paper, from the app or from a shared link, shows its deck with the details a reader wants next: the abstract, links to the PDF, arXiv page and code, and other boards from the same day. On desktop the details sit in a panel beside the deck.

**Blocked by:** 55 (Today's session)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] A reader arriving by a link to a specific slide sees a banner saying so, marked in yellow, with a way to dismiss it
- [ ] The abstract card, the links row and the paper's details (authors, date, topic, arXiv id) match the reference
- [ ] "More from today's session" lists other boards from the same day with their numbers
- [ ] On desktop the deck and the side panel sit side by side; there is one solid-ink control on the page
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
