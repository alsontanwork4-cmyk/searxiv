# 28: Reading progress and history

**What to build:** The app remembers what each visitor has read, which powers the recently-read list, the hide-read filter and the Trending and For you orderings.

**Blocked by:** 16 (Feed tabs, sort and filter); 25 (Guest identity)

**Status:** ready-for-agent

**Spec reference:** 13, 52 (user story numbers unless stated)

- [ ] Reading events (deck seen, furthest slide, finished) are sent without slowing reading, and not for automated clients
- [ ] Furthest slide and finished are stored per visitor and paper
- [ ] A recently-read list is available to the visitor
- [ ] The feed can hide papers already read
- [ ] Trending is ordered by reading and likes over a recent window
- [ ] For you takes the visitor's reading history into account
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
