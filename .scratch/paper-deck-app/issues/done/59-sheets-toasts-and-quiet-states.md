# 59: Sheets, toasts and quiet states

**What to build:** Everything that appears over or instead of a page shares one look: the More, Share, Comments and Sort-and-filter sheets, the undo toast, the offline band and the not-found page.

**Blocked by:** 50 (The look in the reader shell)

**Status:** complete

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] One sheet style: rises from the bottom on phone, sits as a centred panel on desktop, with a title, a close control, focus kept inside it and Escape to close
- [x] More, Share, Comments and Sort-and-filter sheets match their reference screens
- [x] Toast: dark, with its action ("Undo", "Try again") outlined rather than filled
- [x] The offline notice is a grey status band, not yellow
- [x] Not-found page: a plain heading with the missing address folded into the sentence below it, and a way back to the feed
- [x] Works in the dark theme
- [x] Colours, type sizes and spacing come from the shared tokens; no new one-off values
- [x] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

The screenshots use the current Feed, paper page and seeded deck. The approved phone drawings
and Components were used for comparison. The desktop and dark variants follow the dimensions
and colours in `DESIGN.md`. Tap targets remain at least 44 px, including the toast actions and
Published choices, and the phone 404 heading uses the shared 30 px page title. The screenshots
show a failed like for Try again. Flagging, comment reporting and downloads belong to issues
40, 41 and 61 respectively.
