# 18: Link preview images

**What to build:** A shared link shows a preview image of the slide it points at.

**Blocked by:** 17 (Paper page and slide links)

**Status:** complete

**Spec reference:** 74 (user story numbers unless stated)

- [x] A paper link previews its cover; a slide link previews that slide
- [x] The image is rendered once and stored; later requests are served from storage
- [x] The image is replaced when the deck changes
- [x] The paper page's metadata points at the image
- [x] Images exist only for published decks
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
