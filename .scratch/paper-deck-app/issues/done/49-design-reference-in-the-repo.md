# 49: Design reference in the repo

**What to build:** Build agents can open the repository and see exactly what every screen should look like. The approved design (plain slides led by the paper's own title and a figure, inside a grey app) currently lives outside the repository; this ticket brings it in as a written set of design rules plus one reference image per screen.

_This ticket needs the design sources, which are kept outside the repository, so the design session does it rather than the build loop._

**Blocked by:** None (can start immediately)

**Status:** complete

**Parent:** 13 (Visual identity)

**Design reference:** `DESIGN.md` and `docs/design-reference/` (added by issue 49). **Spec reference:** decision 9

- [x] A design rules document at the repository root covers: colour tokens in light and dark, the nine topic palettes, the type scale including the phone minimums (small print 12 px, body 13 px), spacing, corner radii, and the rules for each component (buttons, chips, tabs, sheets, toasts, board tiles)
- [x] It states the two colour rules: yellow only marks where the reader is (current tab, chosen filter, the link arrived by, the passage a reviewer is checking) and is never a button or decoration; topic colour appears only in board tiles, the highlighted part of a figure, table or equation, and a small square beside a topic name
- [x] One reference image exists for every designed screen on phone and desktop, for each of the eight slide types, and for the look-and-parts sheets
- [x] An index names each screen and the ticket that builds it
- [x] The open choice about quieter board tiles is recorded with both versions shown
- [x] The existing InstaXiv research document is left unchanged
- [x] Nothing in it reuses InstaXiv's name, logo, palettes or cover art
