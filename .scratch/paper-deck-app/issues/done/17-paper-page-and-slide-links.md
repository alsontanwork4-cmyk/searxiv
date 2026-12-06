# 17: Paper page and slide links

**What to build:** Every paper has its own shareable page, and a link can point at one slide.

**Blocked by:** 15 (Feed)

**Status:** complete

**Spec reference:** 22, 23, 24, 75 (user story numbers unless stated)

- [x] Each published paper has its own address, rendered on the server with its title, summary and authors
- [x] The linked paper is visibly marked as the one requested, with more papers below it
- [x] An address can name a slide and opens on that slide
- [x] The page carries structured metadata for search engines, and a plain text version of the deck is available
- [x] An unknown paper gives the not-found page and status
- [x] A deck that is not published cannot be reached
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
