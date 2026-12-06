# 15: Feed

**What to build:** The home page shows published decks as cards in a scrolling column that keeps loading as the reader scrolls.

**Blocked by:** 11 (Slide renderer, part 1: carousel and text slides); 14 (App shell and themes)

**Status:** complete

**Spec reference:** 1, 5, 6, 7, 9, 15, 16, 17 (user story numbers unless stated)

- [x] Each card shows the deck, the title, authors, topic, slide count and read time
- [x] More cards load on scroll; the paging cursor is opaque and cannot be forged
- [x] At the end, a message says when new papers will arrive
- [x] A status line under the header explains what the feed is showing
- [x] A card's caption expands to the summary and abstract
- [x] Each card links to the PDF, the arXiv page and the code where present
- [x] A card's public content is the same for everyone and is cacheable at the edge; the viewer's own state is fetched separately
- [x] Loading and error states are shown
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
