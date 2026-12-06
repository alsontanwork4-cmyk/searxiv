# 59: Sheets, toasts and quiet states

**What to build:** Everything that appears over or instead of a page shares one look: the More, Share, Comments and Sort-and-filter sheets, the undo toast, the offline band and the not-found page.

**Blocked by:** 50 (The look in the reader shell)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] One sheet style: rises from the bottom on phone, sits as a centred panel on desktop, with a title, a close control, focus kept inside it and Escape to close
- [ ] More, Share, Comments and Sort-and-filter sheets match their reference screens
- [ ] Toast: dark, with its action ("Undo", "Try again") outlined rather than filled
- [ ] The offline notice is a grey status band, not yellow
- [ ] Not-found page: a plain heading with the missing address folded into the sentence below it, and a way back to the feed
- [ ] Works in the dark theme
- [ ] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
