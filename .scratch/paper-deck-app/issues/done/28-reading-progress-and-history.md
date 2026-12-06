# 28: Reading progress and history

**What to build:** The app remembers what each visitor has read, which powers the recently-read list, the hide-read filter and the Trending and For you orderings.

**Blocked by:** 16 (Feed tabs, sort and filter); 25 (Guest identity)

**Status:** complete

**Spec reference:** 13, 52 (user story numbers unless stated)

- [x] Reading events (deck seen, furthest slide, finished) are sent without slowing reading, and not for automated clients
- [x] Furthest slide and finished are stored per visitor and paper
- [x] A recently-read list is available to the visitor
- [x] The feed can hide papers already read
- [x] Trending is ordered by reading and likes over a recent window
- [x] For you takes the visitor's reading history into account
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
