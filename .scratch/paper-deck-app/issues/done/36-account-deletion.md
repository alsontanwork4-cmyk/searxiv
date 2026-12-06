# 36: Account deletion

**What to build:** An account holder can delete their account and data.

**Blocked by:** 31 (Google sign-in)

**Status:** complete

**Spec reference:** 63 (user story numbers unless stated)

- [x] Deletion is offered in Settings and needs an explicit confirmation
- [x] The account, its likes, saves, collections, history and flags are removed
- [x] Its comments are emptied and shown as deleted
- [x] The session ends and the browser returns to a fresh guest
- [x] Deletion cannot be triggered by a forged request
- [x] Tests drive the running app from outside (HTTP requests, and a real browser where a screen is involved) and pass

Verified against the account data in this branch. Issue 32's saved papers and collections
and issue 40's flags need entries in the ownership inventory when their migrations land.
