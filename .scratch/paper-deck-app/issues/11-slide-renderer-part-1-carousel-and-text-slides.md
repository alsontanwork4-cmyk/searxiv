# 11: Slide renderer, part 1: carousel and text slides

**What to build:** A reader can read a deck in a 4:5 carousel. Cover, before-and-after, steps, limitations and outro slides render from a contract-valid deck, and the reader moves through them by swipe, on-screen arrows or the arrow keys, with a progress bar and a slide counter.

**Blocked by:** 03 (Walking skeleton)

**Status:** ready-for-agent

**Spec reference:** 2, 3, 4, 20, 69, 70, 76 (user story numbers unless stated)

- [ ] Each of the five slide types shows every field the deck contract defines for it
- [ ] Slides change by swipe, by on-screen arrows and by the left and right keys
- [ ] A progress bar and a slide counter show position and length
- [ ] Slide text scales with the slide's width, so proportions hold at any size
- [ ] With the reduced-motion preference set, slides change without animation
- [ ] The deck is announced as a carousel to screen readers and every control has a name
- [ ] The outro links to the PDF, the arXiv page and the code where present, and copies the BibTeX entry
- [ ] Authors and arXiv are credited on every deck
- [ ] An unknown slide type shows a safe fallback and does not break the deck
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
