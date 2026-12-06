# 14: App shell and themes

**What to build:** The frame every page sits in: navigation that adapts to screen size, and light, dark and match-system themes with no flash of the wrong one.

**Blocked by:** 03 (Walking skeleton)

**Status:** complete

**Spec reference:** 64, 65, 70, 71 (user story numbers unless stated)

- [x] Wide screens show a left rail, a main column and a right rail; mid widths show an icon rail; phones show a bottom tab bar
- [x] Navigation reaches Feed, Explore, Flow, Library and Settings (placeholder pages are fine here)
- [x] Light, dark and match-system themes can be chosen and the choice is remembered on the device
- [x] The theme is applied before the page first paints, verified in a browser test
- [x] Navigation uses proper landmarks, every control has a name, everything is reachable by keyboard with a visible focus
- [x] Privacy and terms pages exist with placeholder text marked for the owner's review
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
