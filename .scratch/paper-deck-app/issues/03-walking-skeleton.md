# 03: Walking skeleton

**What to build:** The app runs on a developer's machine and shows one seeded deck end to end: a page request reaches the server, the server reads a paper and its deck from a real local database, and the reader sees the deck's headline. This ticket also chooses the web framework, starts version control for the project, and sets the pattern for tests at the running-app seam.

**Blocked by:** 01 (Deck contract)

**Status:** ready-for-agent

**Spec reference:** 1, 25, 73 (user story numbers unless stated)

- [ ] The framework choice is recorded with its reason, made after checking Cloudflare's current guidance; it server-renders paper pages and runs on Cloudflare's runtime
- [ ] Version control is started for the project (none exists today)
- [ ] One command starts the app locally with a local database holding a valid sample deck from the deck contract ticket
- [ ] Opening the home page shows that deck's headline
- [ ] An unknown address returns a real not-found page with a not-found status and a way back to the feed
- [ ] An unknown paper returns a not-found status, not a success status
- [ ] Responses carry a content security policy and the standard hardening headers
- [ ] One test drives the running app over HTTP and one drives it in a real browser; both pass with one command
- [ ] Typecheck is clean
