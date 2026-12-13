# Spec: searxiv, a swipeable-deck feed for AI papers

Status: draft, written 2026-12-06. Not yet published to an issue tracker (none is set up for this project).

The app is called **searxiv** (the owner's choice, 2026-12-06); this document also calls it "the app". It is modelled on instaxiv.com, which was reverse-engineered first. That research sits beside this file, with its supporting material in `../instaxiv/`:

- `architecture.md` — InstaXiv's backend, API, data model and identity
- `design.md` — InstaXiv's screens, slide system and design tokens
- `../instaxiv/rebuild-kit.css` — tokens and component CSS extracted from InstaXiv

Each implementation decision below is marked **Decided** (the owner chose it), **Proposed** (suggested during discussion and not yet confirmed) or **Open** (needs a prototype or a check).

## Vocabulary

| Term | Meaning |
|---|---|
| Paper | One arXiv paper, identified by its arXiv id |
| Listing | The set of new papers arXiv announces on one weekday |
| Deck | The slides that explain one paper |
| Slide | One 4:5 panel of a deck, of a fixed type |
| Card | A paper plus its deck, its counters and the viewer's state for it |
| Figure | An image taken from the paper itself |
| Illustration | A diagram made by AI for the deck, not taken from the paper |
| Topic | One of a fixed set of subject areas a paper is tagged with |
| Palette | The set of colours a deck is drawn in, chosen by topic |
| Feed | The scrolling column of cards on the home page |
| Explore | The searchable grid of deck covers |
| Flow | The full-screen view showing one deck at a time |
| Guest | A visitor identified only by a device cookie |
| Account | A guest who has signed in with Google |
| Collection | A named group of saved papers; the default one is the Reading List |
| Reviewer | A person allowed to approve, edit or reject decks |
| Review queue | The list of decks waiting for a reviewer |
| Flag | A reader's report that a slide is inaccurate |
| Pipeline | The scheduled job that turns a listing into decks awaiting review |

---

## Problem Statement

Around a hundred or more AI papers appear on arXiv every weekday. People who want to keep up — researchers, engineers and curious readers — cannot read them all, and an abstract rarely says what a paper actually found, how it works, or where it falls short.

Existing help is either a list of abstracts, which is slow to scan, or a tool that summarises a PDF the reader must first find and upload. A reader with ten spare minutes has no quick, trustworthy way to learn what mattered today.

The owner wants to offer this as a free public product, and carries its running costs personally, so it must be cheap to run and its summaries must be reliable enough to publish under their name.

## Solution

A free public website that publishes about ten AI papers each weekday, each explained as a short swipeable deck. Each paper determines the length, story and visuals.

Readers can use it with no account. They scroll a feed, browse a wall of covers by topic, search, or lean back in a one-deck-at-a-time view. They can like and comment as guests, and sign in with Google to save papers into collections and download slides.

Decks are written by AI from the paper and **every deck is approved by a human before it goes public**. A paper's own figures are shown only when its licence allows reuse; otherwise the deck uses an AI-made illustration that is labelled as such.

The product follows InstaXiv's structure and editorial type approach, with its own name, logo, colour palettes and cover-art styles.

---

## User Stories

### Reading as a guest

1. As a guest, I want to open the site and see today's decks without signing in, so that I can start reading immediately.
2. As a guest, I want each card to show a cover with a headline and one key number, so that I can judge a paper at a glance.
3. As a guest, I want to swipe or use arrow buttons to move through a deck's slides, so that I can read at my own pace.
4. As a guest, I want a progress bar and a slide counter on each deck, so that I know how long it is and where I am.
5. As a guest, I want to see the slide count and read time on every card, so that I can pick something that fits my time.
6. As a guest, I want the feed to load more cards as I scroll, so that I never hit a "next page" button.
7. As a guest, I want a clear message when I reach the end of the feed, so that I know when new papers will arrive.
8. As a guest, I want to switch the feed between For you, Trending, Fresh and Topics, so that I can choose how papers are picked.
9. As a guest, I want a line under the tabs explaining what I am looking at, so that the feed's contents make sense on a quiet day.
10. As a guest, I want to sort the feed by newest, most trending, shortest or longest, so that I can match my mood.
11. As a guest, I want to limit the feed to today, 7 days, 30 days or all time, so that I can catch up after time away.
12. As a guest, I want to show only papers with code, so that I can find work I can run.
13. As a guest, I want to hide papers I have already read, so that the feed stays fresh.
14. As a guest, I want my chosen tab and filters to be in the page address, so that I can share or return to a filtered view.
15. As a guest, I want to expand a card's caption to read the full summary and abstract, so that I can go deeper without leaving the feed.
16. As a guest, I want links to the paper's PDF, its arXiv page and its code, so that I can go to the source.
17. As a guest, I want to copy a paper's BibTeX entry, so that I can cite it.
18. As a guest, I want to zoom into a figure, so that I can read small detail.
19. As a guest, I want every figure to say whether it is from the paper or an illustration, so that I know what the authors actually drew.
20. As a guest, I want a clear account of the limitations in every deck, so that I do not come away with an overstated view.
21. As a guest, I want equations rendered properly with each symbol explained, so that I can follow the maths.
22. As a guest, I want a paper's own page with a shareable address, so that I can send it to someone.
23. As a guest arriving from a shared link, I want to see clearly which paper I was sent, so that I am not confused by the feed around it.
24. As a guest, I want a link that opens on a specific slide, so that I can point someone at one result.
25. As a guest, I want a helpful page when an address does not exist, so that I am not silently bounced elsewhere.

### Exploring and searching

26. As a guest, I want a grid of deck covers, so that I can survey many papers quickly.
27. As a guest, I want to filter the grid by topic, so that I can stay in my area.
28. As a guest, I want to search by title or author, so that I can find a specific paper.
29. As a guest, I want to paste an arXiv link or id into search, so that I can jump straight to that paper's deck.
30. As a guest, I want the grid to load more as I scroll and to tell me when it ends, so that I know how much there is.
31. As a guest, I want a clear message and a suggestion when a search finds nothing, so that I know what to try next.
32. As a guest, I want my search text in the page address, so that the back button restores it.

### Flow

33. As a guest, I want a full-screen view with one deck per screen, so that I can read without distraction.
34. As a guest, I want to swipe up or press a key for the next paper, so that moving on is effortless.
35. As a guest opening Flow from a card, I want it to start on that paper and slide and continue in the same order as my feed, so that I do not lose my place.
36. As a guest, I want the screen tinted in the deck's colours, so that each paper feels distinct.
37. As a guest, I want optional ambient music that is off by default, so that I can choose a lean-back mood.
38. As a guest arriving in Flow by a direct link, I want the back control to take me somewhere sensible, so that I am not thrown out of the site.

### Reacting as a guest

39. As a guest, I want to like a paper with a button or a double-tap, so that I can mark what I enjoyed.
40. As a guest, I want my likes to be remembered on this device, so that I can find them again.
41. As a guest, I want to read comments on a paper, so that I can see what others thought.
42. As a guest, I want to comment under a generated name, so that I can join in without an account.
43. As a guest, I want to attach a comment to a specific slide, so that my point has context.
44. As a guest, I want to reply to a comment, so that discussions stay together.
45. As a guest, I want to change my display name, so that I am not stuck with the generated one.
46. As a guest, I want to delete my own comment, so that I can take back a mistake.
47. As a guest, I want to report a comment, so that abuse gets handled.
48. As a guest, I want to hide a paper and see fewer like it, with an undo, so that my feed improves without risk.
49. As a guest, I want to follow or mute topics, so that the feed reflects my interests.
50. As a guest, I want to flag a slide as inaccurate with a reason, so that mistakes get fixed.
51. As a guest, I want to share a paper by copying a link or using my device's share sheet, so that sharing is one tap.
52. As a guest, I want a list of papers I have recently read, so that I can return to one.
53. As a guest, I want to see clearly when an action failed, so that I am not left thinking it worked.

### Accounts

54. As a guest, I want to sign in with Google in one step, so that I do not need a new password.
55. As a guest, I want sign-in to be asked for only when I try to save or download, so that it never blocks reading.
56. As a new account holder, I want my guest likes, comments, history and settings to move to my account, so that I lose nothing.
57. As an account holder, I want to save a paper to my Reading List with one tap, so that I can come back to it.
58. As an account holder, I want to create collections and choose which one a paper goes in, so that I can organise my saves.
59. As an account holder, I want to download a slide as an image sized for social feeds, so that I can post it.
60. As an account holder, I want to download a whole deck as a set of images, so that I can share the full story.
61. As an account holder, I want my library to follow me across devices, so that I am not tied to one browser.
62. As an account holder, I want to sign out, so that I can use a shared device safely.
63. As an account holder, I want to delete my account and data after confirming, so that I stay in control.

### Settings and comfort

64. As a reader, I want light, dark and match-system themes, so that the site suits my eyes.
65. As a reader, I want the theme applied before the page paints, so that I never see a flash of the wrong one.
66. As a reader, I want to choose which tab the app opens on and its default order, so that it starts where I like.
67. As a reader, I want keyboard shortcuts for next paper, next slide, save, zoom and open PDF, so that I can read at a desk without the mouse.
68. As a reader, I want a list of the shortcuts, so that I can learn them.
69. As a reader who prefers reduced motion, I want slide changes and animations to respect that, so that the site is comfortable.
70. As a reader using a screen reader, I want every control named and decks announced as carousels, so that I can use the site.
71. As a reader on a phone, I want a bottom tab bar and full-width slides, so that the app feels native.
72. As a reader, I want to add the site to my home screen and have recent decks available offline, so that I can read on poor connections.
73. As a reader, I want pages to load quickly wherever I am, so that the site feels responsive.

### Sharing and discovery from outside

74. As someone who receives a shared link, I want a preview image showing the slide, so that I know what I am opening.
75. As a search engine, I want each paper page to carry structured metadata and a readable text version, so that it can be indexed.
76. As a reader, I want clear attribution to the authors and to arXiv on every deck, so that credit is given.

### Reviewing decks

77. As a reviewer, I want a queue of decks awaiting approval, so that I know what needs my attention.
78. As a reviewer, I want to see a deck next to its paper, so that I can check it against the source.
79. As a reviewer, I want each number in a deck linked to where it appears in the paper, so that checking is fast.
80. As a reviewer, I want automatic checks to mark anything suspicious, so that I look hardest where it matters.
81. As a reviewer, I want to edit a slide's text, so that I can fix a small error without regenerating.
82. As a reviewer, I want to send a deck back for regeneration with a note, so that larger problems are corrected.
83. As a reviewer, I want to reject a paper outright, so that weak decks never go public.
84. As a reviewer, I want to approve a deck and have it published, so that good decks reach readers promptly.
85. As a reviewer, I want flagged decks to come back to my queue, so that reader reports are acted on.
86. As a reviewer, I want to see what a flag said and which slide it concerned, so that I can find the problem.
87. As a reviewer, I want to unpublish a deck, so that a serious error can be pulled immediately.
88. As a reviewer, I want to see reported comments and remove them, so that the site stays civil.
89. As a reviewer, I want every approval, edit and rejection recorded with who and when, so that decisions can be traced.

### Operating the product

90. As the owner, I want the pipeline to run every weekday without my involvement, so that the review queue is ready each morning.
91. As the owner, I want to set how many papers are selected per day, so that I can match the reviewers' time.
92. As the owner, I want to see why each paper was selected, so that I can tune the selection.
93. As the owner, I want the pipeline to check each paper's licence and record it, so that figure reuse is defensible.
94. As the owner, I want to see what each deck cost to produce, so that I can control spending.
95. As the owner, I want a spending limit on metered calls and token counts without a dollar cap for subscription calls.
96. As the owner, I want to be told when a pipeline run fails, so that a missed day is noticed.
97. As the owner, I want to add specific well-known papers by id, so that the site launches with a full catalogue.
98. As the owner, I want automated clients blocked from writing, so that bots cannot inflate likes or post spam.
99. As the owner, I want limits on how fast one visitor can comment or flag, so that abuse is contained.
100. As the owner, I want to control who is a reviewer, so that only trusted people can publish.
101. As the owner, I want basic privacy-respecting usage figures, so that I can see whether people read the decks.
102. As the owner, I want hosting costs to stay near zero at a thousand users, so that the free product is sustainable.

---

## Implementation Decisions

### Product decisions

1. **Decided — content.** AI papers from arXiv first. Other fields may follow and are not part of this spec.
2. **Decided — audience.** A free public product. The owner carries all costs.
3. **Decided — figures.** A paper's own figures are shown only when its licence allows reuse. For other papers, AI generates a new diagram.
   - **Proposed:** illustrations are built from what the paper says (method, steps, numbers), not traced from how the original figure looks, and are labelled "Illustration, not from the paper". The owner did not object when this was stated.
   - **Proposed:** the list of licences that allow reuse is a setting. A starting list has not been agreed and needs a legal view.
4. **Decided — quality control.** A human approves every deck before it is public. Nothing publishes automatically.
5. **Decided — volume.** About ten papers per weekday.
   - **Proposed:** seed the launch with a one-off batch of well-known classic papers.
6. **Decided — hosting.** The web app and its storage run on Cloudflare. The Python pipeline and private CLI proxy run on Ubuntu.
7. **Decided — accounts.** Guest-first. Guests read, like and comment under a generated name. Google sign-in is required only to save and to download.
8. **Decided — version 1 scope.** A full feature match with InstaXiv, listed under "Reader features" below.
9. **Decided — look.** InstaXiv's structure and editorial type approach, with a new name, logo, colour palettes and cover-art styles. A look-alike with the name swapped will not be built.

### System shape

Two deployable parts with one contract between them.

- **The web app** runs on Cloudflare: it serves pages, the reader API, the reviewer screens and the ingest interface, and owns the database and file storage.
- **The pipeline** is a scheduled job that reads arXiv, selects papers, writes decks and submits them for review.
- **The deck contract** is the shared definition of a valid deck. The pipeline must produce it and the app must reject anything that does not satisfy it.

Decisions:

- **Proposed:** the pipeline never writes to the database directly. It submits decks through an authenticated ingest interface on the web app, so there is one write path and one place that validates the contract.
- **Proposed:** the pipeline is written in Python, because the strongest tools for reading PDFs and LaTeX are there.
- **Decided — scheduling.** Ubuntu runs the weekday job at 13:23 Malaysia time. GitHub Actions checks for a successful report two hours later and uses GitHub failure notifications. The owner can change the default of ten picks in Paper selection.
- **Decided — web framework (issue 03).** Use Hono on Cloudflare Workers. Hono renders paper HTML in the Worker at request time and leaves interactive views free to add client code as they are built. Wrangler runs the same Worker entry point against local D1 for development and tests. [Cloudflare's Hono guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/more-web-frameworks/hono/) · [Local D1 development](https://developers.cloudflare.com/d1/best-practices/local-development/)
- **Proposed:** the writing model is a current Claude model, set by configuration, not fixed in code.

### Modules

**Web app**

| Module | Responsibility |
|---|---|
| Identity | Issue the guest cookie; Google sign-in; sessions; merging a guest into an account; sign-out; account deletion |
| Catalogue | Papers, decks, topics; reading a card; the paper page; the text rendition |
| Feed | Tabs, sort, time window, filters, cursor paging, ranking, the status line |
| Explore and search | Topic grid, paged; search by title, author, arXiv link or id |
| Reactions | Likes, hides, topic follow and mute, reading progress and history |
| Library | Collections, saves, liked list, recently read |
| Comments | Threads with one reply level, slide attachment, likes, reports, deletion |
| Flags | Recording flags; returning a deck to review at the threshold |
| Review | The queue, deck states, editing, regeneration requests, approval, unpublishing, comment moderation, the audit record |
| Ingest | Accepting decks from the pipeline, validating them against the deck contract |
| Sharing | Share links to a slide, preview images, share counts |
| Protection | Automated-client check, rate limits, security headers |
| Telemetry | Receiving reading events; deriving progress, history and trending |
| Reader client | Shell, carousel, slide renderer, Flow, sheets, export, music, offline support, shortcuts |

**Pipeline**

| Module | Responsibility |
|---|---|
| Listing reader | Fetch the day's AI listing and each paper's metadata and licence |
| Selector | Score the listing and choose the day's papers, recording why |
| Source reader | Obtain the paper's text, equations and figures |
| Deck writer | Produce a deck that satisfies the deck contract |
| Verifier | Check every number and claim in the deck against the paper; record where each was found |
| Figure handler | Extract and convert reusable figures; produce illustrations otherwise |
| Submitter | Send the deck, its evidence and its cost to the ingest interface |

### The deck contract

A deck belongs to one paper and one version of that paper. It has a schema version, a one-sentence summary, a read time, and an ordered list of slides numbered from 1.

Every deck starts with a cover and ends with an outro. The eight slide types and their fields:

| Type | Fields |
|---|---|
| Cover | Kicker, headline, optional hero statistic (value and label), original title, short author line, date, optional affiliation and venue, and a figure (image, aspect ratio, source, text alternative when supplied) |
| Contrast | Heading, a "before" (label and text), an "after" (label and text), optional takeaway |
| Figure | Figure reference, image, aspect ratio, heading and caption (optional for illustrations with alternative text), **source** (from the paper, or illustration), and for paper figures the licence and attribution |
| Steps | Heading, one or more steps each with a title and body |
| Equation | Heading, LaTeX, a plain-language intuition, a legend of symbols with meanings and accent colours |
| Results table | Heading, columns with a better-direction marker, rows with method, values, a "proposed" marker and optional delta, a footnote, optional table or bar display |
| Limitations | Heading, caveats each with a title and detail, optional "best used when" |
| Outro | Takeaways, a caveat if there is no limitations slide, links (PDF, arXiv page, optional code, project and model pages), BibTeX |

Cover figures and figure slides use the same source rules from decision 3. Paper figures require a licence and attribution. Illustrations carry an explicit credit on the slide.

**Proposed:** alongside the deck, the pipeline submits evidence — for each number in the deck, the passage of the paper it came from — which the review screen shows and which is never public.

### Data model

| Entity | Key contents |
|---|---|
| Paper | arXiv id, version, title, abstract, authors, arXiv categories, topics, primary topic, published date, licence, links, shelf (for classics) |
| Deck | Paper, schema version, slides, summary, read time, state, cost, evidence |
| Deck state | Draft → in review → published; also rejected, needs regeneration, unpublished |
| User | Id, generated or chosen display name, guest or account, Google identity when signed in, followed and muted topics, preferences |
| Like, hide, save | User and paper; saves also name a collection |
| Collection | Owner, name, papers |
| Reading progress | User, paper, furthest slide, completed |
| Comment | Paper, author, optional parent, optional slide, body, soft-deleted marker |
| Comment like, comment report | User and comment |
| Flag | User, paper, slide, reason, note |
| Review action | Reviewer, deck, action, time, note |
| Selection record | Listing date, paper, score, reasons, selected or not |

Counters shown on a card (likes, saves, comments) are derived from these.

### API contract

Resource-style JSON over HTTPS, authenticated by cookie. Errors are a JSON object with an error message. Three groups:

- **Reader:** profile (read, update, delete account); feed; explore; search; one paper; like; save; hide; flag; share; comments (list, post, delete, like, report); collections (list, create); library (liked, history, one collection); session (sign in, sign out); telemetry.
- **Reviewer:** queue; one deck with evidence; edit a slide; approve; reject; request regeneration; unpublish; reported comments; remove a comment.
- **Pipeline:** submit a deck; report a run's outcome.

InstaXiv's equivalents are documented in `architecture.md` section 6 and are a sound starting shape.

### Departures from InstaXiv

These follow from weaknesses found in the research. All are **Proposed**.

| InstaXiv behaviour | This app |
|---|---|
| Nothing dynamic is cached at the edge | Paper and deck content is the same for everyone, so it is cached. The viewer's own state (liked, saved, progress) is fetched separately. |
| Explore returns 120 full cards in one 1.1 MB response | Explore is paged and returns covers only |
| Link-preview images are regenerated on every request, taking about 3.5 seconds | Rendered once and stored |
| An unknown address returns a blank page and a redirect | A real not-found page with the correct status |
| An unknown paper returns a success status | A not-found status |
| Feed tab, filters and search text are not in the address | They are |
| The feed's ordering seed can be set by the caller | The cursor is opaque and cannot be forged |
| No security headers | A content security policy and the standard hardening headers |
| An internal test page and the admin route name are publicly discoverable | Reviewer screens require sign-in and are not listed in anything public |
| A failed write gives no feedback | Every failed write shows a message |
| The carousel ignores the reduced-motion preference | It respects it |
| The paper page looks identical to the home feed | The requested paper is visibly marked |
| Flow's back control relies on browser history | It falls back to the feed |
| Feed and library tabs lack tab semantics | Proper tab roles |
| Sign-in runs through Firebase | Google sign-in is built directly, with no third-party identity service |
| The service worker caches personalised responses marked private | Only public content is cached offline |

### Reader features in version 1

Feed with four tabs, sort and filter; paper page and slide deep links; Explore with topics and search; Flow; likes with double-tap; saves and collections; comments attached to slides; hide and undo; topic follow and mute; flag an inaccuracy; share by link and device share sheet; link-preview images; slide and deck download; ambient music in Flow; offline reading and home-screen install; keyboard shortcuts; light and dark themes; settings.

**Proposed:** the "For you" ranking starts as a blend of newest and most-liked and becomes personal as reading data accumulates.

### Identity

- A guest is created on first visit with a long-lived cookie that scripts cannot read.
- Signing in with Google creates or opens an account and merges the guest's likes, comments, history and settings into it.
- Reviewers are accounts on an allow-list controlled by the owner.

### Protection

All **Proposed**, raised when guest commenting was chosen: writes from automated clients are refused; commenting and flagging are rate-limited per visitor; comments can be reported and removed.

### Review workflow

- Every submitted deck enters the queue as "in review".
- A reviewer approves, edits then approves, requests regeneration, or rejects.
- Only approved decks are public.
- **Proposed:** three flags from different readers return a published deck to the queue. It stays public while queued unless a reviewer unpublishes it.

### Design

- Layout, slide system, overlay pattern and type roles follow `design.md`.
- New: name, logo, the topic palettes and the cover-art styles.
- The fonts InstaXiv uses are open-licence and may be reused or replaced.
- `../instaxiv/rebuild-kit.css` is a reference for structure and measurements. Its colour values are InstaXiv's and must be replaced.

---

## Testing Decisions

### What makes a good test here

A test exercises behaviour a reader, reviewer or the pipeline can observe at a boundary: a request and its response, a page and what is on it, a listing in and a deck out. It does not assert on internal functions, database rows or component structure, so the internals can be reorganised without rewriting tests.

### Seams

**These two seams are proposed and need the owner's confirmation.**

1. **The running web app.** Tests start the app with a real local database and drive it from outside: HTTP requests for the API, and a real browser for reader and reviewer flows. This one seam covers identity, feed, explore, reactions, library, comments, flags, review, ingest, protection and the reader client.
2. **The pipeline run.** Tests give the pipeline a recorded arXiv listing and recorded paper sources, with the model's responses recorded, and assert on what it submits. arXiv and the model are the only things replaced, and they are replaced at the edge.

The deck contract is checked at both: the pipeline's output must satisfy it, and the app's ingest must refuse anything that does not.

### What is tested

- **Web app, by HTTP:** guest creation; sign-in and guest merge; feed paging and filters; search including arXiv links; likes, saves and the sign-in gate on saving; comments and their limits; flags reaching the threshold; rate limits and the automated-client refusal; reviewer-only access; ingest validation; that unpublished and unapproved decks are never served.
- **Web app, by browser:** reading a deck by swipe, button and key; Flow navigation; each sheet; theme with no flash; reduced motion; the not-found page; offline reading; keyboard-only use.
- **Pipeline:** selection is repeatable for a given listing; every deck satisfies the contract; figures from papers without a reuse licence are never submitted as paper figures; every number in a deck has evidence; the run stops at the spending limit; a failed run is reported.

### Prior art

None. This is a new project with no existing tests. The first tests written at each seam set the pattern for the rest.

### Acceptance of the deck writer

Automated tests cannot judge whether a deck is a good explanation. That is judged by a person: in the prototype, a reviewer checks about ten decks against their papers and records every error found. The result decides whether the daily review is realistic.

---

## Out of Scope

- Fields other than AI, and sources other than arXiv.
- Any payment, subscription, advertising or sponsorship.
- Publishing a deck without human approval.
- Native phone apps.
- Languages other than English.
- Sign-in methods other than Google.
- Showing PDFs inside the app; the app links to arXiv.
- Email, push notifications and newsletters.
- Letting readers request or upload a paper.
- Reusing InstaXiv's name, logo, written decks, palettes or cover art.
- Legal review of figure reuse and of arXiv's reuse rules. It is needed, and is not something this spec provides.

---

## Further Notes

### Build order

Build the pipeline prototype before any of the app: fetch one day's listing, select ten papers, write a deck for each, render them, and have a person review them against the papers. Every reader feature depends on having accurate decks to show.

### Open items

| Item | How it gets settled |
|---|---|
| Whether AI writes accurate decks | Across [two AI reviews](prototype-review.md), nine of ten decks drew requests for corrections. TraceWitness pairs results from different tests and reverses the comparison. Human review remains open |
| Review workload | The owner chose ten papers per weekday. Measure time including corrections on all ten. The first AI pass took 63.5 machine minutes. Human time is unknown |
| Whether the number check helps the reviewer | All 50 flags in 303 checks were false alarms in the sample. Reviewers still need to check framing, tables and whether the cited passages support each claim |
| Which figure source to use | [Source experiment](figures-experiment.md) suggests HTML first, then LaTeX or manual PDF crops. Owner choice and legal review remain open |
| How to score papers for selection | [Current scoring](selection-prototype.md) selected seven of 24 tied at the cutoff by arXiv ID. Compare the 17 omitted abstracts before accepting the rule |
| AI cost per deck | [Per-deck usage](prototype-review.md#review-record) totals 192,142 input and 11,658 output tokens. Dollar cost is unknown on the prototype subscription |
| Live pipeline verification | Observe the first scheduled Ubuntu run and verify delivery of GitHub failure notifications |
| Which licences allow figure reuse | [Reuse review](reuse-review.md#paper-figures) proposes CC BY 4.0 with figure-level checks. Legal sign-off and the [AI processing and disclosure decisions](reuse-review.md#original-illustrations-and-processing) remain open |
| arXiv's rules on reusing metadata and abstracts in a public product | The [API terms](https://info.arxiv.org/help/api/tou.html) cover descriptive metadata and abstracts under CC0. Include the [acknowledgement and disclaimer](reuse-review.md#metadata-and-acknowledgement) and link to arXiv for downloads |
| The two testing seams | Owner's confirmation |

### Known facts worth carrying forward

- arXiv offers a query API, an RSS feed per category, OAI-PMH for bulk metadata, and paid bulk files. Its terms ask for at least three seconds between requests and one connection at a time.
- arXiv publishes on weekdays only, so the pipeline has nothing new at weekends.
- InstaXiv indexes about 3,160 papers and makes decks for about 9% of them; its decks run from 6 to 16 slides.
- At about a thousand users, Cloudflare hosting was estimated at roughly $0–5 a month, from published prices and an assumed usage level. AI writing and reviewer time are separate and likely larger.
- Reviewing ten decks a day was estimated at about an hour. That is an estimate, not a measurement.

### Risks

- **Accuracy.** A wrong number published under the owner's name is the main product risk. Human approval, the verifier and reader flags all exist to contain it.
- **Reviewer time.** Ten decks every weekday is a standing commitment for someone.
- **Scope.** Version 1 is the full feature set, chosen over a smaller first release, so it will take longer to reach readers.
- **Guest comments.** Chosen over requiring sign-in to comment, so moderation load is higher.
- **Figure rights.** Reuse depends on a licence list that has not been legally reviewed.
- **Same content as an existing product.** The app covers the same papers as InstaXiv, so its accuracy and its own look are what set it apart.
