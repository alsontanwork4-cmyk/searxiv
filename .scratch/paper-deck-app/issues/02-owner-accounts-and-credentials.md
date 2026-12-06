# 02: Owner: accounts and credentials

**What to build:** The owner creates the outside accounts the build depends on and gives the agent what it needs to use them. An agent can produce a step-by-step walkthrough for these on request, but cannot do them.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human (only the owner can do this)

**Spec reference:** 102 (user story numbers unless stated)

- [ ] A Cloudflare account exists and the command-line tool on the build machine is signed in to it
- [ ] A domain is chosen, or a placeholder address is accepted for now
- [ ] A Google sign-in client exists, with its id and secret stored as secrets and not in any project file
- [ ] An AI model key exists with a monthly spending limit set on the provider's side
- [ ] A private repository on a code host exists for the project, or the owner confirms local-only for now
