# 12: Slide renderer, part 2: equation, results and figure slides

**What to build:** The three richer slide types render: an equation with each symbol explained, a results table, and a figure that says where it came from and can be zoomed.

**Blocked by:** 11 (Slide renderer, part 1: carousel and text slides)

**Status:** ready-for-agent

**Spec reference:** 18, 19, 21 (user story numbers unless stated)

- [x] Equation slides render the maths properly, with the plain-language intuition and a legend of symbols
- [x] Results tables show which direction is better per column, mark the proposed method's row, and show deltas and the footnote
- [x] Figure slides show the image and caption, and state either that it is from the paper (with licence and attribution) or that it is an illustration, not from the paper
- [x] A figure can be zoomed and closed again by touch, mouse and keyboard
- [x] A long table or equation does not overflow the slide at phone width
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
