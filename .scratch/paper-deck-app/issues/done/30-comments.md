# 30: Comments

**What to build:** Guests read and write comments on a paper, optionally attached to a slide.

**Blocked by:** 15 (Feed); 25 (Guest identity); 27 (Write protection)

**Status:** complete

**Spec reference:** 41, 42, 43, 44, 46 (user story numbers unless stated)

- [x] A paper's comments can be read, and the count shows on its card
- [x] A guest posts under their display name, within a length limit
- [x] A comment can be attached to a slide; it shows which slide and jumps to it
- [x] A comment can be replied to, one level deep
- [x] An author can delete their own comment; if it has replies it shows as deleted
- [x] A comment can be liked
- [x] Posting is rate-limited and refused for automated clients, using the shared write protection
- [x] Comment text is always displayed as plain text
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
