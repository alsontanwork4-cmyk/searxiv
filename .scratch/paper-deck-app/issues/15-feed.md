# 15: Feed

**What to build:** The home page shows published decks as cards in a scrolling column that keeps loading as the reader scrolls.

**Blocked by:** 11 (Slide renderer, part 1: carousel and text slides); 14 (App shell and themes)

**Status:** ready-for-agent

**Spec reference:** 1, 5, 6, 7, 9, 15, 16, 17 (user story numbers unless stated)

- [ ] Each card shows the deck, the title, authors, topic, slide count and read time
- [ ] More cards load on scroll; the paging cursor is opaque and cannot be forged
- [ ] At the end, a message says when new papers will arrive
- [ ] A status line under the header explains what the feed is showing
- [ ] A card's caption expands to the summary and abstract
- [ ] Each card links to the PDF, the arXiv page and the code where present
- [ ] A card's public content is the same for everyone and is cacheable at the edge; the viewer's own state is fetched separately
- [ ] Loading and error states are shown
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
