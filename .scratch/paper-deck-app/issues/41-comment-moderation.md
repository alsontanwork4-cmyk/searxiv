# 41: Comment moderation

**What to build:** Readers report abusive comments and reviewers remove them.

**Blocked by:** 30 (Comments); 38 (Review queue and approval)

**Status:** ready-for-agent

**Spec reference:** 47, 88 (user story numbers unless stated)

- [ ] A reader can report a comment with a reason
- [ ] Reviewers see reported comments with their context
- [ ] A reviewer can remove a comment, after which readers no longer see it, or dismiss the report
- [ ] Removals are recorded with who and when
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
