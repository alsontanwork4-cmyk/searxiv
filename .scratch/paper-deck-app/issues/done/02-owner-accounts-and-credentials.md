# 02: Owner: accounts and credentials

**What to build:** The owner creates the outside accounts the build depends on and gives the agent what it needs to use them. An agent can produce a step-by-step walkthrough for these on request, but cannot do them.

**Blocked by:** None (can start immediately)

**Status:** complete

**Spec reference:** 102 (user story numbers unless stated)

- [x] A Cloudflare account exists and the command-line tool on the build machine is signed in to it
- [x] A domain is chosen, or a placeholder address is accepted for now
- [x] A Google sign-in client exists, with its id and secret stored as secrets and not in any project file
- [x] The owner chose a subscription proxy without a dollar cap in place of a metered key
- [x] The owner supplied the public project repository

## Release update, 13 December 2026

Cloudflare hosts the app on workers.dev. The private CLI proxy on Ubuntu returned a live GPT-6.3 Astra response with medium reasoning. Credentials stay outside the repository.
