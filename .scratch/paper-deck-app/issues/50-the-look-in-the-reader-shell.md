# 50: The look in the reader shell

**What to build:** Every page of the app stops looking like an unstyled document and takes on the searxiv look: a light grey ground with white sheets on it, near-black ink, the three typefaces, the logo, and the navigation (top bar, phone tab bar, desktop side rail). The current place in the navigation is marked in yellow. Light and dark themes both work, with no flash of the wrong theme on load.

This ticket sets up the shared tokens every later design ticket uses. Page contents stay as they are for now.

**Blocked by:** 49 (Design reference in the repo)

**Status:** ready-for-agent

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [ ] Colour, type, spacing and radius tokens from the design rules exist once and the shell uses them, in light and dark
- [ ] The nine topic palettes exist as tokens in light and dark, and text on every palette meets the AA contrast level
- [ ] The three typefaces are served by the app itself, so they still appear when reading offline
- [ ] The logo and wordmark appear in the top bar; the home-screen icons match
- [ ] The phone tab bar and the desktop side rail match the reference; the current destination is marked in yellow and nothing else is
- [ ] The primary button is solid ink; yellow is never used on a button
- [ ] Every control keeps a visible keyboard focus ring and a tap target of at least 44 px
- [ ] No colour value from the InstaXiv reference kit remains in the shell
- [ ] Screenshots at 390×844 and 1440×900, in light and dark, are checked against the matching reference screens before merge
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
