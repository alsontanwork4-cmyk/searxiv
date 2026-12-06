# searxiv

searxiv explains AI papers from arXiv in short slide decks.

## Local development

Run `make setup` to install the locked Python and Node dependencies and the Playwright browser. Start the app with `npm run dev` and open `http://127.0.0.1:8787`. The command applies local D1 migrations and loads the deck contract sample before starting the Worker.

Local D1 data persists in `.wrangler/state`. The D1 ID in `web/wrangler.jsonc` is a placeholder for local development. Issue 04 provisions the hosted database.

Run `make lint`, `make typecheck`, and `make test` from the repository root. The HTTP and browser tests run against a local Worker on a port assigned by the OS and use a fresh D1 state directory on every run.

## Pipeline ingest

Configure the Worker secret `PIPELINE_INGEST_TOKEN`. For local development, set it in `web/.dev.vars`. The Python pipeline can use `pipeline.ingest.IngestClient` with the app's base URL and the same token. Both endpoints take JSON with the `Authorization: Bearer <token>` header.

| Endpoint | Request and response |
| --- | --- |
| `POST /api/ingest/decks` | Send `deck` from the deck contract, `evidence` as a list of `{path, passage}` entries, and `costUsdMicros` as a non-negative integer. `path` is a JSON Pointer into the deck. A new deck returns `201` and a private receipt with its paper ID, version, state, evidence and cost. A retry for the same paper version returns the stored receipt with `200`. A contract failure returns `422` with error paths and reasons. |
| `POST /api/ingest/runs` | Send `runId`, `outcome` (`succeeded`, `failed` or `stopped`), and an optional `message`. The app stores the latest report for that run ID and returns it with `200`. |

Reader routes use the `published_decks` view, which selects the latest published version of each paper and exposes its deck content. Use the view for future Explore, search, and preview requests. Check it before serving a stored preview image.

Include `paperMetadata` with a non-empty `primaryTopic` and `abstract` when submitting a deck with source metadata. The Python client takes this as `paper_metadata`. The feed shows the metadata of the published paper version.
