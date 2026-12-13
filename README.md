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

Sign in from Settings, then select **Open review queue** or open `/review`. Accounts that signed in before the app requested verified email need to sign out and sign in again. Open a deck to check it against the abstract and number evidence. **Approve and publish** publishes that version and records the reviewer's account ID and the time in the private audit record.

Three distinct readers flagging slides in the same deck version send it back to the queue. It stays public while it awaits review. Set the optional `FLAG_REVIEW_THRESHOLD` Worker variable to a positive integer to change that count. In local development, set it in `web/.dev.vars`.

## Weekday paper review

On Ubuntu, the systemd user timer `searxiv.timer` starts `searxiv.service` at 13:23 Asia/Kuala_Lumpur on weekdays (05:23 UTC). The job runs `.venv/bin/python -m pipeline.daily` in `~/.local/share/searxiv/app` with a private `.env`. The separate `searxiv-proxy.service` listens on loopback. Check the next run with `systemctl --user list-timers searxiv.timer` and its result with `journalctl --user -u searxiv.service`. User lingering keeps both available across logouts. The server runs an installed copy. Update the Python files, `pipeline/fit-slide.js`, contract and locked dependencies there when the pipeline changes. The renderer uses system Chrome on Linux when installed. Otherwise install Chromium with `.venv/bin/python -m playwright install --only-shell chromium` for the service user. Keep the Chromium sandbox enabled.

The [GitHub Actions workflow](.github/workflows/weekday.yml) checks for a successful weekday report at 07:23 UTC. Set the repository variable `PIPELINE_MONITOR_ENABLED=true` for this check and keep `PIPELINE_ENABLED=false` while Ubuntu runs generation. A missing report, failed job or unreachable Worker fails the check. GitHub needs only the `pipeline` environment's `SEARXIV_URL` and `PIPELINE_INGEST_TOKEN` to monitor the run.

The pipeline uses the UTC listing date. All generated decks go to the private review queue. The writer designs each complete slide in HTML and CSS. It can draw with inline SVG and typeset with MathML. The next paper sees short design notes from earlier papers in the same run. A sandboxed Chromium instance renders each design offline with page scripts disabled. Only static PNGs, plain text and evidence reach the review app. Send the deck back with a note for changes to the rendered design. The job stores slide PNGs in R2 and records the listing licence. For classics, a licence is recorded only when OAI metadata matches the requested version. It does not copy paper figures. See the [prototype review](docs/prototype-review.md) for accuracy concerns and open decisions.

- Open `/owner/selection` to set the next weekday's number of new papers from 0 to 100. The default is 10. Zero still allows pending revisions. Owners and allow-listed reviewers can inspect daily scores and reasons at `/owner/selection` and `/review/selection` respectively.
- Open `/owner/pipeline` for daily and monthly costs, outstanding reservations, failures and missed weekdays. Costs use the UTC date of the AI request. Replaying yesterday's listing spends today's budget.
- A reviewer can send a paper back twice. The job includes their note in the writing request. The previous draft and evidence remain accessible in review history. After two failed paid attempts for the same request, the next run returns the previous draft for manual review.

### Optional GitHub-hosted generation

Disable the Ubuntu timer before switching hosts. Deploy the Worker with its migrations before enabling the job. Create a GitHub environment named `pipeline` restricted to the main branch. Set its secrets `PIPELINE_INGEST_TOKEN` (matching the Worker) and `AI_API_KEY` (a remote model with a provider spending limit). Set these environment variables in GitHub.

| Variable | Value |
| --- | --- |
| `SEARXIV_URL` | HTTPS origin of the deployed Worker |
| `AI_BASE_URL`, `AI_MODEL` | HTTPS chat completions base URL including API prefix, and model ID |
| `AI_REASONING_EFFORT` | Optional reasoning level, e.g. `medium` |
| `AI_BILLING` | Defaults to `metered`. Use `subscription` for a CLI proxy with no per-token charge or daily dollar cap. The next three variables apply to metered requests only. |
| `MODEL_PRICES_TOML` | Price table text in the format of [model_prices.toml](pipeline/model_prices.toml), with rates for this exact model |
| `AI_CONTEXT_TOKENS` | Provider's maximum combined billable input and output tokens per request |
| `DAILY_LIMIT_USD_MICROS` | Daily budget as a positive integer in millionths of a US dollar |

For metered calls, the Worker reserves the full context window at the higher token rate. It replaces the reservation with the estimated cost once usage is known, including invalid AI responses. Missing usage leaves the reservation in place. Incorrect rates or context limits can understate real charges. Keep the provider limit in place. If the next reservation cannot fit, the job stops and leaves completed drafts in review.

Watch the repository and enable [GitHub Actions failure notifications](https://docs.github.com/en/subscriptions-and-notifications/how-tos/managing-github-actions-notifications) on the receiving account. Failed and stopped jobs exit nonzero. To run generation on GitHub at 05:23 UTC on weekdays, set the **repository variable** `PIPELINE_ENABLED` to `true`. Manual runs default to a recorded replay using an isolated Worker without any production credentials. Clear the replay checkbox on main to retry a recent live listing date. Existing paper versions skip generation.

### Local runs

The CLI uses `SEARXIV_URL` to choose where drafts go. Use a local Worker and matching test token for development. Keep a loopback CLI proxy on its host. GitHub-hosted runners cannot access that address. For a subscription proxy, configure `AI_BILLING=subscription`, `AI_MODEL=gpt-6.3-astra` and `AI_REASONING_EFFORT=medium` in the ignored `.env`, and omit `--prices`. Token counts remain visible in the owner dashboard. For metered calls, put the price table in a separate file. Both metered commands below use the configured AI provider and share the daily spending limit. Classics skip any existing paper regardless of version.

```sh
uv run --locked --no-sync python -m pipeline.daily --prices /path/to/prices.toml
uv run --locked --no-sync python -m pipeline.daily --prices /path/to/prices.toml --classics 1412.6980v9 1706.03762
```

For an offline replay without provider calls, use `node --test web/test/pipeline.test.js`. It runs recorded arXiv and AI responses through the Python job against an isolated local Worker.
