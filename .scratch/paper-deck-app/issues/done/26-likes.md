# 26: Likes

**What to build:** A guest can like a paper and find their likes again.

**Blocked by:** 15 (Feed); 25 (Guest identity)

**Status:** complete

**Spec reference:** 39, 40 (user story numbers unless stated)

- [x] A paper is liked by a button or by double-tapping the deck, and unliked the same way
- [x] The count changes at once and survives a reload
- [x] A visitor can like a paper only once
- [x] A list of liked papers is available to the guest
- [x] The viewer's liked state is fetched separately from the card's public content
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
