# 04: First deploy

**What to build:** The walking skeleton is live on Cloudflare at a public address, with its database and file storage created there, so every later ticket can be shown working on the real platform.

**Blocked by:** 02 (Owner: accounts and credentials); 03 (Walking skeleton)

**Status:** ready-for-agent

**Spec reference:** 73, 102 (user story numbers unless stated)

- [x] The skeleton is reachable at a public address on Cloudflare
- [x] The database and file storage exist on Cloudflare and the seeded deck is served from them
- [x] Deploying is one repeatable command
- [x] Secrets live in Cloudflare's secret store, not in project files
- [x] The not-found page and security headers behave as they do locally
- [x] A smoke test can be pointed at the deployed address and passes

## Ralph pass

The deployment and smoke commands are implemented. A recording Wrangler stand-in verified the selected account and command order, resource reuse on a second run, and refusal before any provisioning when the required Worker secret is missing. The stand-in applied the migrations and seed twice against real local D1. Wrangler reported no pending migrations on the second run. The HTTP smoke test verified the seeded Feed, 404 response and security headers against the local Worker.

This pass had no authorization to create Cloudflare resources or deploy. The unchecked criteria require the orchestrator's authenticated Cloudflare environment. Export `CLOUDFLARE_ACCOUNT_ID` and the signed-in `XDG_CONFIG_HOME`. The target account needs R2 enabled and a workers.dev subdomain registered. Then run these commands from the repo root. Confirm initial Worker creation if prompted, and set `SEARXIV_URL` to the public address printed by `make deploy`.

```sh
make setup
./node_modules/.bin/wrangler secret put PIPELINE_INGEST_TOKEN --config web/wrangler.jsonc
make deploy
make smoke URL="$SEARXIV_URL"
```

Commands run in this pass include `make setup`, `node --test web/test/first-deploy.test.js web/test/smoke.test.js`, `make lint`, `make typecheck`, and `make test`. The first full test run hit a timeout in the existing Feed figure browser test. The full rerun passed all 10 contract tests and 156 Node tests.

## Live release (orchestrator, 2026-12-06)

The owner chose the Cloudflare account and the workers.dev name. The orchestrator stored `PIPELINE_INGEST_TOKEN` in Cloudflare's secret store, then ran `make deploy`: it created the `searxiv` D1 database and the `searxiv-preview-images` R2 bucket, applied 11 migrations, seeded the sample deck and published the Worker at https://searxiv.searxiv.workers.dev. A second `make deploy` applied no migrations, wrote no rows and printed the same address. `make smoke URL=https://searxiv.searxiv.workers.dev` passed. A new workers.dev name needs a few minutes before its certificate is issued; until then the address refuses connections.
