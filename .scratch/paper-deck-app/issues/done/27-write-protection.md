# 27: Write protection

**What to build:** Writes are protected from bots and abuse, and a reader always sees when an action failed. Built on likes first; later write tickets reuse the same mechanism.

**Blocked by:** 26 (Likes)

**Status:** complete

**Spec reference:** 53, 98, 99 (user story numbers unless stated)

- [x] Writes from automated clients are refused with a clear error
- [x] Writes are rate-limited per visitor, and going over the limit gets a clear response
- [x] Every failed write shows the reader a visible message and undoes the change shown on screen
- [x] The mechanism is shared, so comments, flags and reports use it without rebuilding it
- [x] Tests can act as a real visitor without the protection being switched off in production
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
