# 20: Search

**What to build:** The reader finds a specific paper by title, author, arXiv link or arXiv id.

**Blocked by:** 19 (Explore grid)

**Status:** complete

**Spec reference:** 28, 29, 31, 32 (user story numbers unless stated)

- [x] Search matches titles and authors
- [x] Pasting an arXiv link or id goes straight to that paper's deck; if the paper has no deck, the reader is told so
- [x] The search text is in the page address and the back button restores it
- [x] A search with no results shows a clear message and a suggestion
- [x] Only published decks are found
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
