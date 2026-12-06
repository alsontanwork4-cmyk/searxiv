# 17: Paper page and slide links

**What to build:** Every paper has its own shareable page, and a link can point at one slide.

**Blocked by:** 15 (Feed)

**Status:** ready-for-agent

**Spec reference:** 22, 23, 24, 75 (user story numbers unless stated)

- [ ] Each published paper has its own address, rendered on the server with its title, summary and authors
- [ ] The linked paper is visibly marked as the one requested, with more papers below it
- [ ] An address can name a slide and opens on that slide
- [ ] The page carries structured metadata for search engines, and a plain text version of the deck is available
- [ ] An unknown paper gives the not-found page and status
- [ ] A deck that is not published cannot be reached
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
