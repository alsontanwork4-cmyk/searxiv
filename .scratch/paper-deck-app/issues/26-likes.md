# 26: Likes

**What to build:** A guest can like a paper and find their likes again.

**Blocked by:** 15 (Feed); 25 (Guest identity)

**Status:** ready-for-agent

**Spec reference:** 39, 40 (user story numbers unless stated)

- [ ] A paper is liked by a button or by double-tapping the deck, and unliked the same way
- [ ] The count changes at once and survives a reload
- [ ] A visitor can like a paper only once
- [ ] A list of liked papers is available to the guest
- [ ] The viewer's liked state is fetched separately from the card's public content
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
