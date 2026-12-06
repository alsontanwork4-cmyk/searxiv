# searxiv

searxiv explains AI papers from arXiv in short slide decks.

## Local development

Run `make setup` to install the locked Python and Node dependencies and the Playwright browser. Start the app with `npm run dev` and open `http://127.0.0.1:8787`. The command applies local D1 migrations and loads the deck contract sample before starting the Worker.

Local D1 data persists in `.wrangler/state`. The D1 ID in `web/wrangler.jsonc` is a placeholder for local development. Issue 04 provisions the hosted database.

Run `make lint`, `make typecheck`, and `make test` from the repository root. The HTTP and browser tests run against a local Worker on a port assigned by the OS and use a fresh D1 state directory on every run.

## One-paper pipeline prototype

Set `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` in the environment or in the ignored root `.env` file. Use the OpenAI-compatible URL prefix, including any API path before `/chat/completions`. Pass an arXiv ID with a version suffix to pin the source or omit the suffix to use the current version.

```sh
uv run --locked --no-sync python -m pipeline.prototype 1412.6980v9 --output-dir prototype-review
```

Open `prototype-review/index.html` in a browser to read the deck alongside the linked arXiv paper and PDF. The directory also contains the contract-checked `deck.json` and `run.json` with input and output token counts. The prototype writes local review files.

Use `--prices PATH` to supply a per-model TOML price table in the format of `pipeline/model_prices.toml`. Rates are USD per million input and output tokens. The run records a USD estimate when prices and token counts are available and reports an unknown cost otherwise.

## Pipeline ingest

Configure the Worker secret `PIPELINE_INGEST_TOKEN`. For local development, set it in `web/.dev.vars`. The Python pipeline can use `pipeline.ingest.IngestClient` with the app's base URL and the same token. Both endpoints take JSON with the `Authorization: Bearer <token>` header.

| Endpoint | Request and response |
| --- | --- |
| `POST /api/ingest/decks` | Send `deck` from the deck contract, `evidence` as a list of `{path, passage}` entries, and `costUsdMicros` as a non-negative integer. `path` is a JSON Pointer into the deck. A new deck returns `201` and a private receipt with its paper ID, version, state, evidence and cost. A retry for the same paper version returns the stored receipt with `200`. A contract failure returns `422` with error paths and reasons. |
| `POST /api/ingest/runs` | Send `runId`, `outcome` (`succeeded`, `failed` or `stopped`), and an optional `message`. The app stores the latest report for that run ID and returns it with `200`. |

Reader routes use the `published_decks` view, which selects the latest published version of each paper and exposes its deck content. Use the view for future Explore, search, and preview requests. Check it before serving a stored preview image.

Include `paperMetadata` with a non-empty `primaryTopic` and `abstract` when submitting a deck with source metadata. The Python client takes this as `paper_metadata`. The feed shows the metadata of the published paper version.
