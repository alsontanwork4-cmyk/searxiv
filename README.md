# searxiv

searxiv explains AI papers from arXiv in short slide decks.

## Local development

Run `make setup` to install the locked Python and Node dependencies and the Playwright browser. Start the app with `npm run dev` and open `http://127.0.0.1:8787`. The command applies local D1 migrations and loads the deck contract sample before starting the Worker.

Local D1 data persists in `.wrangler/state`. The D1 ID in `web/wrangler.jsonc` is a placeholder for local development.

To use Google sign-in locally, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the git-ignored `web/.dev.vars` file and open `http://localhost:8787`. Register `http://localhost:8787/auth/google/callback` as a redirect URI on the Google **Web application** client. With either value missing, the app starts and Settings shows that Google sign-in is not configured. [Wrangler local secrets](https://developers.cloudflare.com/workers/configuration/environment-variables/#local-development-with-secrets)

To open the usage report locally, set `OWNER_ACCESS_SECRET` in `web/.dev.vars`, start the Worker, and visit `/owner/usage`. Enter the secret in the form. The owner session lasts eight hours.

Run `make lint`, `make typecheck`, and `make test` from the repository root. The HTTP and browser tests run against a local Worker on a port assigned by the OS and use a fresh D1 state directory on every run.

## One-paper pipeline prototype

Set `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` in the environment or in the ignored root `.env` file. Use the OpenAI-compatible URL prefix, including any API path before `/chat/completions`. Pass an arXiv ID with a version suffix to pin the source or omit the suffix to use the current version.

```sh
uv run --locked --no-sync python -m pipeline.prototype 1412.6980v9 --output-dir prototype-review
```

Open `prototype-review/index.html` in a browser to read the deck alongside the linked arXiv paper and PDF. The directory also contains the contract-checked `deck.json` and `run.json` with input and output token counts. The prototype writes local review files.

Review `evidence.json` for each checked number's deck path, original value, and passage from the versioned PDF. A suspicious number has a null passage. `run.json` records the totals under `numberCheck`. The verifier compares text and recognized units, so reviewers should still check that the quoted passage supports the slide's claim.

Use `--prices PATH` to supply a per-model TOML price table in the format of `pipeline/model_prices.toml`. Rates are USD per million input and output tokens. The run records a USD estimate when prices and token counts are available and reports an unknown cost otherwise.

## Cloudflare deployment

Run `make setup`, export `CLOUDFLARE_ACCOUNT_ID` for the target account, and use an existing Wrangler sign-in. If the sign-in uses a separate configuration directory, export its `XDG_CONFIG_HOME` in the same shell. Enable R2 and register a workers.dev subdomain in the target account if this is its first use of those services.

Set the pipeline token, a separate randomly generated owner access secret, and the Google client ID and secret with Wrangler's interactive prompts. If Wrangler offers to create the initial Worker, confirm and continue. Use the same pipeline token in the pipeline client.

```sh
./node_modules/.bin/wrangler secret put PIPELINE_INGEST_TOKEN --config web/wrangler.jsonc
./node_modules/.bin/wrangler secret put OWNER_ACCESS_SECRET --config web/wrangler.jsonc
./node_modules/.bin/wrangler secret put GOOGLE_CLIENT_ID --config web/wrangler.jsonc
./node_modules/.bin/wrangler secret put GOOGLE_CLIENT_SECRET --config web/wrangler.jsonc
```

Register `https://searxiv.searxiv.workers.dev/auth/google/callback` as an authorised redirect URI on the Google Web application client for the live Worker. [Google OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect)

Run `make deploy` for the first release and subsequent updates. It requires all four values in Cloudflare's Worker secret store and prints the setup command for each missing secret. Once the secrets are configured, it finds or creates the `searxiv` D1 database and `searxiv-preview-images` R2 bucket, applies pending migrations in order, inserts the sample deck if its paper version is absent, and deploys the Worker. The hosted D1 ID goes into a temporary Wrangler configuration, and local development continues to use the checked-in placeholder.

Set `SEARXIV_URL` to the printed public address and check the Feed, missing page, and security headers over HTTP.

```sh
make smoke URL="$SEARXIV_URL"
```

## Pipeline ingest

Configure the Worker secret `PIPELINE_INGEST_TOKEN`. For local development, set it in `web/.dev.vars`. The Python pipeline can use `pipeline.ingest.IngestClient` with the app's base URL and the same token. Both endpoints take JSON with the `Authorization: Bearer <token>` header.

| Endpoint | Request and response |
| --- | --- |
| `POST /api/ingest/decks` | Send `deck` from the deck contract, `evidence` from the verifier (or a list of `{path, passage}` entries), and `costUsdMicros` as a non-negative integer. `path` is a JSON Pointer into the deck. A new deck returns `201` and a private receipt with its paper ID, version, state, evidence and cost. A retry for the same paper version returns the stored receipt with `200`. A contract failure returns `422` with error paths and reasons. |
| `POST /api/ingest/runs` | Send `runId`, `outcome` (`succeeded`, `failed` or `stopped`), and an optional `message`. The app stores the latest report for that run ID and returns it with `200`. |

Reader routes use the `published_decks` view, which selects the latest published version of each paper and exposes its deck content. Use the view for future Explore, search, and preview requests. Check it before serving a stored preview image.

Include `paperMetadata` with a non-empty `primaryTopic` and `abstract` when submitting a deck with source metadata. The Python client takes this as `paper_metadata`. The feed shows the metadata of the published paper version.

## Review queue

Set the `REVIEWER_EMAIL_ALLOWLIST` Worker secret to the Google-verified email addresses that may review decks, separated by commas or whitespace. Use `web/.dev.vars` for local development. An unset or empty allow-list closes the queue to everyone.

```sh
./node_modules/.bin/wrangler secret put REVIEWER_EMAIL_ALLOWLIST --config web/wrangler.jsonc
```

Sign in from Settings, then open `/review`. Accounts that signed in before the app requested verified email need to sign out and sign in again. Open a deck to check it against the abstract and number evidence. **Approve and publish** publishes that version and records the reviewer's account ID and the time in the private audit record.

Three distinct readers flagging slides in the same deck version send it back to the queue. It stays public while it awaits review. Set the optional `FLAG_REVIEW_THRESHOLD` Worker variable to a positive integer to change that count. In local development, set it in `web/.dev.vars`.
