# 35: Slide and deck download

**What to build:** An account holder downloads a slide, or a whole deck, as images sized for social feeds.

**Blocked by:** 12 (Slide renderer, part 2: equation, results and figure slides); 31 (Google sign-in)

**Status:** complete

**Spec reference:** 59, 60 (user story numbers unless stated)

- [x] The current slide downloads as a 4:5 image
- [x] A whole deck downloads as one file containing an image per slide
- [x] A guest who tries is prompted to sign in
- [x] Downloaded images match the on-screen slide, including equations and figures
- [x] Each image credits the authors, the arXiv id and the app
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
