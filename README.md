# searxiv

searxiv explains AI papers from arXiv in short slide decks.

## Local development

Run `make setup` to install the locked Python and Node dependencies and the Playwright browser. Start the app with `npm run dev` and open `http://127.0.0.1:8787`. The command applies local D1 migrations and loads the deck contract sample before starting the Worker.

Local D1 data persists in `.wrangler/state`. The D1 ID in `web/wrangler.jsonc` is a placeholder for local development. Issue 04 provisions the hosted database.

Run `make lint`, `make typecheck`, and `make test` from the repository root. The HTTP and browser tests run against a local Worker on a port assigned by the OS and use a fresh D1 state directory on every run.
