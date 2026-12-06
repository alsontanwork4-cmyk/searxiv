# 12: Slide renderer, part 2: equation, results and figure slides

**What to build:** The three richer slide types render: an equation with each symbol explained, a results table, and a figure that says where it came from and can be zoomed.

**Blocked by:** 11 (Slide renderer, part 1: carousel and text slides)

**Status:** ready-for-agent

**Spec reference:** 18, 19, 21 (user story numbers unless stated)

- [ ] Equation slides render the maths properly, with the plain-language intuition and a legend of symbols
- [ ] Results tables show which direction is better per column, mark the proposed method's row, and show deltas and the footnote
- [ ] Figure slides show the image and caption, and state either that it is from the paper (with licence and attribution) or that it is an illustration, not from the paper
- [ ] A figure can be zoomed and closed again by touch, mouse and keyboard
- [ ] A long table or equation does not overflow the slide at phone width
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
