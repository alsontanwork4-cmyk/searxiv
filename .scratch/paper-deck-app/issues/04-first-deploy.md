# 04: First deploy

**What to build:** The walking skeleton is live on Cloudflare at a public address, with its database and file storage created there, so every later ticket can be shown working on the real platform.

**Blocked by:** 02 (Owner: accounts and credentials); 03 (Walking skeleton)

**Status:** ready-for-agent

**Spec reference:** 73, 102 (user story numbers unless stated)

- [ ] The skeleton is reachable at a public address on Cloudflare
- [ ] The database and file storage exist on Cloudflare and the seeded deck is served from them
- [ ] Deploying is one repeatable command
- [ ] Secrets live in Cloudflare's secret store, not in project files
- [ ] The not-found page and security headers behave as they do locally
- [ ] A smoke test can be pointed at the deployed address and passes
