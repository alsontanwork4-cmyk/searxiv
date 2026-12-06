# 20: Search

**What to build:** The reader finds a specific paper by title, author, arXiv link or arXiv id.

**Blocked by:** 19 (Explore grid)

**Status:** ready-for-agent

**Spec reference:** 28, 29, 31, 32 (user story numbers unless stated)

- [ ] Search matches titles and authors
- [ ] Pasting an arXiv link or id goes straight to that paper's deck; if the paper has no deck, the reader is told so
- [ ] The search text is in the page address and the back button restores it
- [ ] A search with no results shows a clear message and a suggestion
- [ ] Only published decks are found
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
