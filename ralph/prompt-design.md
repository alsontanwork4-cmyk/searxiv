# YOUR TASK

You are one pass of a Ralph loop on the **searxiv** repository: a free public website that explains
AI papers from arXiv as short swipeable slide decks. An orchestrator has already chosen the one issue
you work on. It is printed above this prompt, with recent commits. Do that issue and nothing else.

This is a **design issue**: the app's behaviour already exists with plain styling, and your job is to
make one part of it match the approved design while every existing behaviour keeps working.

Other agents are working on other issues at the same time, each in its own git worktree. You are in
yours, on your own branch.

# READ FIRST

1. The issue above. Its acceptance criteria are the definition of done.
2. `DESIGN.md` at the repository root: the design rules. Colours, type, spacing and component rules
   come from it, never from your own taste.
3. `docs/design-reference/README.md`, then the drawings it lists for your issue. Look at the picture
   in `screens/` for the whole screen, and read the matching file in `html/` for exact values (its
   inline styles carry them). The drawings are static pictures with sample content: do not copy their
   markup. Build in the app's own structure.
4. `docs/spec.md` for vocabulary (paper, deck, slide, card, guest, reviewer...). Use the spec's words
   in code, tests and commit messages.
5. `progress.txt` and the recent commits, to see what exists and what earlier passes decided.
6. The smallest part of the codebase you need.

`docs/architecture.md` and `docs/design.md` describe another site (InstaXiv) that searxiv is modelled
on. They are reference for behaviour only. Never copy its colours, logo, artwork, wording or CSS.

# DECISIONS ALREADY MADE (do not reopen)

- Everything runs on Cloudflare: Workers for the site, Cloudflare's SQL database and object storage.
- The pipeline is Python. The web app follows the framework and file layout already in `web/`.
- Top-level layout: `contract/` (the deck contract and sample decks), `web/` (the app),
  `pipeline/` (the Python pipeline). Follow whatever already exists.
- Guests are identified by a cookie; Google sign-in is the only sign-in; a human approves every deck.
- The look is decided: plain "figure first" slides inside a grey app, as `DESIGN.md` records it.
  Board tiles are built as drawn (solid topic colour); a quieter variant stays an open choice.

# HOW TO BUILD THE DESIGN

- **Tokens first.** Shared colours, type sizes, spacing and radii are CSS custom properties defined
  once in the shell's stylesheet (issue 50 creates them). Use them. If a value in `DESIGN.md` has no
  token yet, add the token beside the others, named the way they are named. No one-off values.
- **The two colour rules.** Yellow only marks where the reader is (the current tab, a chosen filter,
  the link arrived by, the passage a reviewer is checking). It is never a button and never decoration.
  Topic colour appears only in board tiles, the highlighted part of a figure, table or equation, and a
  small square beside a topic name.
- **The paper holds the attention.** A slide is a plain sheet: no colour fields, no decorative art, no
  giant numbers. The interface around it is quieter still.
- **Phone type minimums.** At phone width, small print is at least 12 px and body text at least 13 px.
- **Light and dark.** Every screen you touch works in both themes. Flow alone is a dark stage in both.
- **Keep behaviour.** Every existing test keeps passing. If the design changes markup that an old test
  reads, change the test so it checks the same behaviour, and never delete a behaviour check.
- **Accessibility holds.** Visible keyboard focus, tap targets of at least 44 px, AA text contrast,
  and the reduced-motion setting respected. Motion is not designed yet: keep existing transitions.
- **Fonts are served by the app.** No request to an outside font service at run time. Font files come
  from the fonts' official open-licence releases, with their licence text beside them.
- Where the drawing and `DESIGN.md` disagree, `DESIGN.md` wins; say so in your final report.

# SCREENSHOTS FOR THE ORCHESTRATOR

There are no pull requests in this loop. Where an acceptance criterion asks for screenshots, take them
from the running local app with a real browser, at 390x844 and 1440x900, in light and dark, and save
them in a folder named `.ralph-shots` at the top of the worktree, named
`<drawing name>-<phone|desktop>-<light|dark>.png` after the reference drawing each one matches.
Open your own screenshots beside the reference pictures and fix what differs before you finish. The
orchestrator moves the folder out before committing and compares them again before merging.

# TEST-DRIVEN DEVELOPMENT (required)

Work in vertical slices: one failing test, the smallest code that passes it, then the next test.

- **Red before green.** Watch each test fail for the right reason before writing the code.
- **One slice at a time.** Do not write all the tests first. Do not add code no test asks for.
- **Test behaviour at the agreed seams, never internals:**
  1. the running web app, driven from outside by HTTP requests and, for anything a reader sees, a
     real browser, against a real local database;
  2. the deck contract checker's public interface (a deck in, a verdict and reasons out).
- **What a design test checks.** What a reader would notice and what must not regress: the rendered
  colour of the thing that marks the current place; the font family a heading actually renders in; the
  smallest text size on a slide at 390 px; that nothing overflows its sheet at 360, 390 and 520 px;
  that a slide keeps its 4:5 shape; tap target sizes; text contrast computed from the rendered
  colours; that a control still does its job after restyling.
- **Expected values come from `DESIGN.md`**, written into the test as literals. Never read the
  expected value out of the app's own stylesheet or tokens: that test passes by construction.
- Do not compare screenshots pixel by pixel in tests, and do not assert on class names or on the
  order of declarations in a stylesheet.
- Do not mock internal collaborators or test private functions.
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
- Several design issues restyle neighbouring screens at once. Put each screen's styles in that
  screen's own stylesheet and touch the shared shell stylesheet only to add a token.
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
