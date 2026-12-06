# 36: Account deletion

**What to build:** An account holder can delete their account and data.

**Blocked by:** 31 (Google sign-in)

**Status:** ready-for-agent

**Spec reference:** 63 (user story numbers unless stated)

- [ ] Deletion is offered in Settings and needs an explicit confirmation
- [ ] The account, its likes, saves, collections, history and flags are removed
- [ ] Its comments are emptied and shown as deleted
- [ ] The session ends and the browser returns to a fresh guest
- [ ] Deletion cannot be triggered by a forged request
- [ ] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass
