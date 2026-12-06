# 18: Link preview images

**What to build:** A shared link shows a preview image of the slide it points at.

**Blocked by:** 17 (Paper page and slide links)

**Status:** ready-for-agent

**Spec reference:** 74 (user story numbers unless stated)

- [ ] A paper link previews its cover; a slide link previews that slide
- [ ] The image is rendered once and stored; later requests are served from storage
- [ ] The image is replaced when the deck changes
- [ ] The paper page's metadata points at the image
- [ ] Images exist only for published decks
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
