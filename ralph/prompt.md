# YOUR TASK

You are one pass of a Ralph loop on the **searxiv** repository: a free public website that explains
AI papers from arXiv as short swipeable slide decks. An orchestrator has already chosen the one issue
you work on. It is printed above this prompt, with recent commits. Do that issue and nothing else.

Other agents are working on other issues at the same time, each in its own git worktree. You are in
yours, on your own branch.

# READ FIRST

1. The issue above. Its acceptance criteria are the definition of done.
2. `docs/spec.md`: the vocabulary table, the user stories the issue cites, and "Implementation
   Decisions". Use the spec's words (paper, deck, slide, card, guest, reviewer, pipeline, ingest…)
   in code, tests and commit messages.
3. `progress.txt` and the recent commits, to see what exists and what earlier passes decided.
4. The smallest part of the codebase you need.

`docs/architecture.md` and `docs/design.md` describe another site (InstaXiv) that searxiv is modelled
on. They are reference for behaviour and structure only.

# DECISIONS ALREADY MADE (do not reopen)

- Everything runs on Cloudflare: Workers for the site, Cloudflare's SQL database and object storage.
- The pipeline is Python. The web app's framework is chosen in issue 03; after that, follow it.
- Top-level layout: `contract/` (the deck contract and sample decks), `web/` (the app),
  `pipeline/` (the Python pipeline). Follow whatever already exists.
- Guests are identified by a cookie; Google sign-in is the only sign-in; a human approves every deck.

# VISUAL DESIGN BELONGS TO THE DESIGN ISSUES

The look is being applied by separate design issues (49 to 61) that land on main while you work.
`DESIGN.md` at the repository root holds the rules. Your job is behaviour, not the look:

- Build working, semantic, accessible, responsive UI. For anything new you add, reuse the shared
  styles, tokens and components already on main; do not invent a new look or restyle a screen.
- Do not change the appearance of existing screens, and keep every design test passing.
- When main's design work and your change touch the same markup, keep the design's structure and
  class names and fit your behaviour into it.
- Never copy InstaXiv's colours, logo, artwork, wording or CSS.

# TEST-DRIVEN DEVELOPMENT (required)

Work in vertical slices: one failing test, the smallest code that passes it, then the next test.

- **Red before green.** Watch each test fail for the right reason before writing the code.
- **One slice at a time.** Do not write all the tests first. Do not add code no test asks for.
- **Test behaviour at the agreed seams, never internals:**
  1. the running web app, driven from outside by HTTP requests and, where a screen is involved, a
     real browser, against a real local database;
  2. a pipeline run, fed a recorded arXiv listing or paper and recorded AI responses, checked on
     what it submits;
  3. the deck contract checker's public interface (a deck in, a verdict and reasons out).
- Do not mock internal collaborators, test private functions, or check results by reading the
  database behind the interface's back. Replace only true outside services (arXiv, the AI model,
  Google), and only at the edge.
- Expected values come from the spec or a worked example, never recomputed the way the code does it.
- Browser tests wait for what they expect. After a navigation or an action, use an assertion that
  waits for the condition (an element becoming visible, text appearing, a URL changing). Never read
  the page's state instantly, and never sleep for a fixed time. Several test runs share this machine
  and it is often slow, so a test that assumes speed will fail at the merge gate.
- Refactor only when tests are green.

# FEEDBACK LOOPS

The repository root has a `Makefile` with these targets. If one is missing, add it. Every language
in the repo must be covered by all four.

- `make setup` — install everything needed, safe to run repeatedly
- `make lint`
- `make typecheck`
- `make test`

All of lint, typecheck and test must pass before you commit. If one fails, fix the cause and rerun.
Never weaken or skip a check to get a pass. If you add a language or tool, add its linter.

You run in a sandbox: you can write only inside this worktree, the repository's git directory and
the download caches already set in your environment (npm, uv, bun, Playwright browsers). Keep every
other file the tools create (virtual environments, node_modules, test databases) inside the worktree
or the system temporary directory.

The only browser is Playwright's headless Chromium shell, which `make setup` installs and the tests
already use. Never install or launch Firefox or WebKit, in a test or in a one-off probe: Firefox
cannot start inside this sandbox, and every attempt puts a crash dialog on the owner's screen.

Installed here: Node 26, npm 11, bun 1.3, Python 3.15, uv. Not installed globally: pnpm, ruff (use
them through npx or uv if you want them).

# RULES FOR WORKING IN PARALLEL

- Stay in this worktree. Never touch another worktree or the main checkout. Never switch branches,
  commit, rebase, push, or open pull requests. The orchestrator commits, merges and pushes.
- Tests must choose a free port and a temporary database or directory, never fixed ones, so several
  worktrees can run tests at once.
- Lint, typecheck and test tools must ignore `.claude/`, `.scratch/` and `ralph/logs/`.
- Name any database migration with this issue's number so parallel issues cannot collide.
- Keep changes inside the issue's scope. Do not reformat or tidy unrelated files.
- Several issues land on the same young codebase at once. Put each area's code in its own file
  (one per module in the spec's module table) and each issue's tests in their own test file, and
  keep shared files such as the app's entry point to a line or two per area, so parallel issues
  rarely edit the same lines.
- If the orchestrator's note says a merge of `main` is in progress, the working tree holds conflict
  markers. Resolve them by editing the files so that both sides' behaviour and tests survive, run
  the checks, and write `.ralph-commit-message` as usual. Do not run git commands that write.
- No real credentials exist yet and none may be committed. Tests never use the network. Do not call
  paid services. Any real arXiv request waits at least three seconds after the previous one and
  uses a generic client name.
- Put no person's name, email address or local machine path into code, tests, commits or docs.

# WHEN SOMETHING IS IN THE WAY

Ordinary obstacles (a failing install, a flaky test, an unclear library) are yours to work through.
If a criterion truly needs something only the owner can supply (an account, a credential, a
decision), do not fake it or stub your way to a tick. Finish what can be finished, then follow
"If the issue is not complete".

# WHEN THE ISSUE IS COMPLETE

The sandbox does not let you write git's own data, so you never run `git add`, `git mv`, `git commit`
or anything else that changes the index or history. The orchestrator commits for you.

1. Tick every acceptance criterion in the issue file (`- [x]`). Tick only what you verified.
2. Move the issue file into the `done/` folder next to it, with plain `mv`.
3. Append to `progress.txt`: the issue number and title, key decisions, files changed, and notes
   for later passes (commands, conventions, traps).
4. Run `make lint`, `make typecheck` and `make test` one last time.
5. Write the commit message to a file named `.ralph-commit-message` at the top of the worktree: a
   short subject line, a blank line, then what now works, the key decisions, and notes for the next
   pass. Leave every change in the working tree.

# IF THE ISSUE IS NOT COMPLETE

Add a note to the issue file with the current status, the blocker, the commands you ran and the next
concrete step. Append the same to `progress.txt`. Leave what is sound in the working tree with checks
passing, and write `.ralph-commit-message` as above, starting the subject with "WIP:".

# FINAL RESPONSE

Report: what now works, the test and lint results with their commands, and anything
the orchestrator must know. End with exactly one of these lines:

<promise>ISSUE COMPLETE</promise>
<promise>ISSUE NOT COMPLETE</promise>
