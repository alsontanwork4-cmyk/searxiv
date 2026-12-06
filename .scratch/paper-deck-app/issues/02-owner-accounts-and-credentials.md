# 02: Owner: accounts and credentials

**What to build:** The owner creates the outside accounts the build depends on and gives the agent what it needs to use them. An agent can produce a step-by-step walkthrough for these on request, but cannot do them.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human (only the owner can do this)

**Spec reference:** 102 (user story numbers unless stated)

- [x] A Cloudflare account exists and the command-line tool on the build machine is signed in to it
- [x] A domain is chosen, or a placeholder address is accepted for now
- [x] A Google sign-in client exists, with its id and secret stored as secrets and not in any project file
- [ ] An AI model key exists with a monthly spending limit set on the provider's side
- [x] A private repository on a code host exists for the project, or the owner confirms local-only for now

## Status (2026-12-06)

Four of five are done; the issue stays open for the AI key.

- Cloudflare: the owner chose the account; the command-line sign-in for it is kept separate from the machine's default sign-in.
- Address: the free address https://searxiv.searxiv.workers.dev is accepted for now. No domain has been bought.
- Google sign-in client: created by the owner. Its id and secret are in Cloudflare's secret store, and in a local `.env` file that git ignores.
- Repository: the owner supplied a public repository rather than a private one.
- AI key: NOT done. For now the pipeline uses a local proxy on the owner's machine (the owner's choice, "first as of now"). It has no spending limit, works only on that machine, and offers no Claude models. A real key with a monthly limit is needed before the pipeline can run anywhere else.
