# InstaXiv — UI and UX design

Reverse-engineered from the public site https://instaxiv.com on 2026-12-06. Companion to `architecture.md` (backend).

**What the product is:** a feed of AI papers from arXiv where each paper becomes a swipeable deck of slides. The interface borrows the skeleton of a social photo app and fills it with editorial, typographic slides.

## How to read this document

| Label | Meaning |
|---|---|
| **Observed** | Seen in a screenshot, rendered DOM, accessibility tree, or as an exact value in the shipped CSS/HTML. Unlabelled statements are observed. |
| **Inferred** | An interpretation of the evidence. Always marked *(inferred)*. |
| **Not reached** | Could not be seen. Listed in [section 15](#15-what-could-not-be-seen). |

Method:

- A real browser (headless Chromium, throwaway profile) driven through 19 scripted scenarios at 1440×900, 1100×800, 820×1000 and 390×844, in light and dark themes.
- Exact values read from the one shipped stylesheet (87 KB, 1,038 rules) and the page HTML.
- 43 screenshots are saved in `../instaxiv/screenshots/`; start with the `sheet-*.png` contact sheets. They are listed in [section 16](#16-screenshots).
- A ready-to-paste CSS token and component file is in `../instaxiv/rebuild-kit.css`. It was syntax-checked only, not rendered side by side with the live site.

---

## 1. The design in one page

1. **Social-app skeleton.** A fixed left rail, one 520 px content column and a sticky right rail. The left rail shrinks to icons, then becomes a bottom tab bar on phones.
2. **One content unit, three lenses.** A paper is a 4:5 carousel. The Feed stacks them, Explore shows them as a wall of covers, and Flow shows one per screen like short-video "reels".
3. **Slides are live HTML, not images.** Eight templates sized entirely in container-query units, so the same markup renders at 520 px, 130 px or 490 px with identical proportions.
4. **Monochrome chrome, colour from content.** The interface is black, white and greys. Every colour on screen comes from the paper's six-colour palette, chosen by topic.
5. **Editorial type.** Serif for anything "said", sans for anything "operated", mono for identifiers.
6. **One overlay primitive.** A bottom sheet on phones and a centred 440 px card on larger screens, reused for options, share, comments, filters, shortcuts and sign-in.
7. **Guest-first.** Everything works without an account; sign-in is asked for only at the moment of saving or downloading.

*(Inferred)* the mood is an editorial magazine inside a social-app frame: a quiet, typographic interface so the jewel-toned slides carry all the energy.

---

## 2. Information architecture

```
instaxiv.com
├── /                    Feed       tabs (not in the URL): For you · Trending · Fresh · Topics
├── /p/<arxivId>         Paper permalink = the Feed with that paper pinned first
│     └── /p/<arxivId>/<slide>      share link that opens on a given slide
├── /explore             Explore    search box + topic chips + 3-column cover grid
│     └── /explore?topic=<slug>     14 topics
├── /flow                Flow       full-screen vertical reels
│     └── /flow?id=<arxivId>        starts at that paper (every Explore tile links here)
├── /saved               Library    tabs: Collections · Liked · Recently read
├── /settings            Settings   Account · Your name · Topics · Feed · Appearance
├── /privacy, /terms     linked from the Settings footer
└── anything else        no 404 page: a blank frame, then a redirect to /
```

Five peer destinations, with no hierarchy deeper than one level. Depth comes from overlays, not from page pushes.

| From | Control | Goes to |
|---|---|---|
| Any page | rail or bottom tab bar | `/`, `/explore`, `/flow`, `/saved`, `/settings` |
| Mobile top bar | search icon | `/explore` |
| Feed post | avatar tile, name | `/p/<id>` |
| Feed post | tap on a slide | `/flow?id=<id>&slide=<n>&session=<seed>` |
| Right rail | "Most saved and shared" row | `/p/<id>` |
| Right rail | topic chip | `/explore?topic=<slug>` |
| Explore tile | whole tile | `/flow?id=<id>` |
| Comments sheet | "Change your name" | `/settings` |
| Flow | Back chevron, Escape | browser history back |

External targets, all opened with `target="_blank" rel="noreferrer"`: `arxiv.org/pdf/<id>`, `arxiv.org/abs/<id>`, GitHub repositories, Hugging Face and project pages.

Absent on every fresh visit: cookie banner, onboarding tour, newsletter modal, install-app banner, ads and site footer.

---

## 3. Global shell

### 3.1 Regions

| Region | ≥1280 px | 1024–1279 | 768–1023 | <768 |
|---|---|---|---|---|
| Left rail (fixed, right border) | 248 px, icon + label | 76 px, icons | 76 px, icons | hidden |
| Top bar (fixed, 52 px, blurred) | hidden | hidden | hidden | logo, theme toggle, search |
| Main column | 520 px max, centred | same | same | full width |
| Right rail (sticky, own scroll) | 320 px | 320 px | hidden | hidden |
| Bottom tab bar (fixed, 56 px + safe area) | hidden | hidden | hidden | 5 equal tabs |
| Toast layer | 32 px from bottom | same | same | 76 px + safe area from bottom |

The main column never exceeds 520 px. Wide screens gain whitespace, not columns.

### 3.2 Wireframes

Desktop, 1440×900:

```
┌──────────────┬──────────────────────────────────────────┬──────────────────────┐
│ [χ] InstaXiv │         ┌──── main 520px ────┐           │ Today on arXiv       │
│              │         │ For you Trending Fresh Topics ⚙│ context sentence     │
│ ▣ Feed       │         │ ─────────────────────────────── │ ┌───────┐ ┌───────┐  │
│ ▢ Explore    │         │ A blend of trending, fresh…     │ │Carous.│ │Papers │  │
│ ▢ Flow       │         │ [Z] Zeng et al.            ···  │ │ 292   │ │ 3,160 │  │
│ ▢ Library    │         │     Zeng et al. in Agents       │ └───────┘ └───────┘  │
│ ▢ Settings   │         │ ┌───────────────────────────┐   │ Most saved and shared│
│              │         │ │ ▬▬ ── ── ── ── ──         │   │ ▪ title              │
│              │         │ │ (● AI for science)   1/6  │   │   Topic, N slides    │
│              │         │ │   4:5 slide, 520×650      │   │ ▪ … ×5               │
│              │         │ └───────────────────────────┘   │ Browse by topic      │
│ ⌨ Shortcuts  │         │ ♡ ▭ ⇪  1/6                 ☆   │ (•Agents)(•Reasoning)│
│ ☾ Dark mode  │         │ 297 likes  6 slides, 2 min      │ disclaimer, 12px     │
└──────────────┴─────────┴─────────────────────────────────┴──────────────────────┘
   248px fixed              centred column                    320px sticky
```

Phone, 390×844:

```
┌──────────────────────────────┐
│ [χ] InstaXiv          ☾   🔍 │  52px fixed, blurred
├──────────────────────────────┤
│ For you Trending Fresh Topics ⚙│ sticky under the top bar
│ A blend of trending, fresh…  │
│ [Z] Zeng et al.          ··· │
│ ┌──────────────────────────┐ │
│ │  4:5 slide, edge to edge │ │  square corners, no arrows
│ └──────────────────────────┘ │
│ ♡ ▭ ⇪ 1/6                ☆  │
│ 298 likes 6 slides, 2 min    │
├──────────────────────────────┤
│ Feed Explore Flow Library Settings │ 56px fixed + safe area
└──────────────────────────────┘
```

### 3.3 Shell components

| Component | Anatomy |
|---|---|
| Logo lockup | 30 px (26 px on phones) rounded-square icon, deep navy with a pale italic chi (χ), beside the serif wordmark "InstaXiv" at weight 600 with tight tracking. The wordmark hides on the rail below 1280 px. |
| Rail nav item | 24 px outline icon + 15 px label, 12 px padding, 12 px radius, grey fill on hover. The active item goes semibold and its icon switches to a filled variant. |
| Rail utilities | "Shortcuts" and "Dark mode" / "Light mode", pinned to the bottom. Shortcuts has no phone equivalent. |
| Bottom tab | 22 px icon over a 10.5 px label; active is full-contrast, semibold and filled. |
| Right rail | "Today on arXiv" serif heading with one context sentence and two stat tiles; "Most saved and shared", a list of five with a gradient swatch each; "Browse by topic", 14 pill chips with coloured dots; a legal disclaimer. Identical on every page except Flow. |

The context sentence is date-aware *(inferred)*. On the Sunday of capture it read: "arXiv doesn't publish on weekends, so your feed leans on the best of the week and the classics."

### 3.4 Shared markup skeleton

```html
<html lang="en" data-theme="dark" class="__variable_newsreader_… __variable_hanken_grotesk_… __variable_ibm_plex_sans_… __variable_ibm_plex_mono_… antialiased">
<body>
  <div class="min-h-dvh">
    <header class="fixed inset-x-0 top-0 z-40 flex h-[52px] items-center justify-between border-b border-line bg-bg/85 px-4 backdrop-blur-xl md:hidden">…</header>
    <aside class="fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col border-r border-line px-3 pb-5 pt-7 md:flex xl:w-[248px]">
      <nav class="flex flex-col gap-1" aria-label="Main">…5 items…</nav>
      <div class="mt-auto flex flex-col gap-1">…Shortcuts, theme toggle…</div>
    </aside>
    <div class="flex justify-center md:pl-[76px] xl:pl-[248px]">
      <main class="w-full max-w-[520px] pb-[calc(70px+env(safe-area-inset-bottom))] pt-[52px] md:pb-10 md:pt-0"></main>
      <aside class="sticky top-0 hidden h-dvh w-[320px] shrink-0 overflow-y-auto pl-16 pr-6 pt-9 lg:block"></aside>
    </div>
    <nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">…5 items…</nav>
  </div>
  <div aria-live="polite" class="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] md:bottom-8"></div>
</body>
```

`<body>` has no classes and there is no page-level footer. The shell, right rail, tab bars, explore search and chips, and all of Settings are server-rendered. Feed lists, the explore grid, Library content and Flow are client-rendered behind skeletons.

---

## 4. Pages

### 4.1 Feed (`/`)

**Purpose:** the default landing surface, a single column of paper carousels.

A sticky, blurred tab bar tops the column, followed by a one-line muted status sentence, then posts stacked with about 40 px gaps on desktop or hairline dividers on phones.

| Tab | Status line | Extra UI |
|---|---|---|
| For you | "A blend of trending, fresh and landmark papers" | Order differs on every load |
| Trending | "Trending, last 7 days" | — |
| Fresh | "No new papers today. Best of the week" (weekend) | — |
| Topics | "All topics" | A second sticky row of chips: "Following" plus the 14 topics, horizontally scrollable |

Tabs are buttons inside `<nav aria-label="Feed">`. The active tab has semibold text and a 2 px rounded underline. Switching tabs does not change the URL; the last tab is remembered in local storage.

A sliders icon to the right opens "Sort and filter". A small red dot appears on it when a non-default filter is active, and the status line appends the filter ("…, code only").

**Post anatomy**

```
[A]  Affiliation or "Surname et al."   [Code]                 ···
     Authors in Topic
┌──────────────────────────────────────────────────────────────┐
│ ▬▬▬▬ ──── ──── ──── ──── ────           progress segments    │
│ (● Kicker)                                             1/6   │
│                generative cover art                          │
│ Headline in display serif, 3–4 lines                         │
│ 28.4  BLEU on WMT14 English to German     hero stat          │
│ ──────────────────────────────────────────────────────────── │
│ Paper title, italic serif                                    │
│ Authors, affiliation   Venue or date          9 slides, 2 min│
│ InstaXiv                                   arXiv 1706.03762  │
└──────────────────────────────────────────────────────────────┘
♡  ▭  ⇪   1/6                                              ☆
297 likes  6 slides, 2 min
Author  TLDR sentence clamped to two lines…
more
View all 5 comments
5 days ago
```

| Part | Detail |
|---|---|
| Avatar tile | 36 px rounded square (9 px radius) with the first letter in serif semibold. Background is the paper's "deep" colour, letter its "glow" colour. |
| Name line | 14 px semibold. Shows the affiliation when known ("Google Brain"), else "Surname et al.". |
| Code badge | 11 px bordered chip, only when a repository exists. |
| Sub-line | 12.5 px muted: "Vaswani et al. in Architectures". |
| Carousel | 4:5 frame. 10 px radius from 768 px; square and edge-to-edge on phones. Story-style segmented progress bar across the top. Circular white 32 px arrow buttons appear on hover or focus, from 768 px only. |
| Action row | Like (heart), Comments, Share, then a mono slide counter; **Save is a star**, right-aligned. 24–25 px outline icons. |
| Counts line | "297 likes" bold, then "6 slides, 2 min" muted. Likes are omitted at zero. |
| Caption | Bold name + TL;DR, 14 px, clamped to two lines with a "more" button. |
| Timestamp | 11.5 px muted. Relative for recent days, absolute beyond ("12 Jun 2017"). |

Expanding the caption shows the full TL;DR, then a light-grey rounded card with the paper title in serif, the complete abstract, a link to the arXiv page, the date and the arXiv category codes.

**Behaviour**

- Infinite scroll: six posts on first paint, more appended as a sentinel nears the viewport. No pager and no "load more" button.
- Only the current slide and its neighbours are rendered; the rest are flat colour placeholders.
- Slide change is native horizontal scroll-snap, one slide per stop.
- Slide text is not selectable.
- Loading state: a skeleton post (grey circle, two bars, one large 4:5 block) with a 1.6 s shimmer. The shell, tabs and right rail are already painted.

### 4.2 Paper permalink (`/p/<arxivId>`)

**It is the Feed.** Same tabs, same status line, same right rail. The requested paper is rendered as the first post, with a visually hidden `<h1>` holding its title, and the normal feed continues underneath.

There is no abstract panel, related-papers block or dedicated header. The paper's extra detail lives in the "more" caption expansion and the More options sheet.

### 4.3 Explore (`/explore`)

**Purpose:** browse or search the whole catalogue as a wall of covers.

```
Desktop                                        Phone
┌──────────── main 520 ────────────┐           ┌──────────────────────────┐
│ [🔍 Search titles, authors, or…] │ sticky    │ [🔍 Search titles, auth…] │
│ (Everything)(Agents)(Reasoning)→ │ sticky    │ (Everything)(Agents)(Re→ │
│ 12 carousels in Architectures    │ if topic  │ ┌──────┬──────┬──────┐   │
│ ┌────────┬────────┬────────┐     │           │ │cover │cover │cover │   │
│ │ cover ⑫│ cover ⑪│ cover ⑩│     │           │ ├──────┼──────┼──────┤   │
│ └────────┴────────┴────────┘     │           │ └──────┴──────┴──────┘   │
└──────────────────────────────────┘           └──────────────────────────┘
```

| Component | Detail |
|---|---|
| Search field | Grey rounded field with a magnifier and the placeholder "Search titles, authors, or paste an arXiv link". A clear button appears once there is text. |
| Topic chips | "Everything" plus 14 topics in one horizontally scrolling row with the scrollbar hidden. Selected is solid black with white text; others have a 1 px outline. |
| Count line | 13 px muted: "12 carousels in Architectures". Absent on unfiltered "Everything". |
| Grid | Always three columns, at every width. 3 px gap (4 px from 768 px). |
| Tile | A miniature **live cover slide** — the same HTML as the Feed cover, shrunk — with a small dark translucent badge showing the slide count. Hover scales the cover to 1.03 over 0.5 s. |

Behaviour:

- Chips update the URL (`/explore?topic=reasoning`). Search text does not.
- Search is as-you-type with no submit button. While searching, the chip row is replaced by the count line.
- Pasting `https://arxiv.org/abs/1706.03762` returns exactly that paper.
- Empty state: "No papers match "zzzzqqqqxx"" in serif, with "Try fewer words or an author's surname." beneath.
- "Everything" showed 120 tiles and did not grow when scrolled to the end.

Because the tile is the real cover at about a quarter scale, its small print is illegible; the headline and hero number stay readable. *(Inferred)* this is intended — tiles read as posters.

### 4.4 Flow (`/flow`)

**Purpose:** a lean-back, one-paper-per-screen reader.

```
Desktop                                                     Phone
┌──────────┬──────────────────────────────────────────┐    ┌────────────────────────┐
│ InstaXiv │   ‹  [G] Google Brain            🔇  ···  │    │ ‹ [C] Canale & Soulis 🔇···│
│ Feed     │          Vaswani et al. in Architectures  │    │ ▬▬ ── ── ── ── ──       │
│ Explore  │      ┌──────────────────────────┐         │    │                        │
│ ▣ Flow   │      │ ▬▬ ── ── ── ── ── ──     │         │    │   4:5 slide, full width │
│ Library  │      │    4:5 slide ≈ 488×610   │         │    │                        │
│ Settings │      └──────────────────────────┘   (♡)   │    ├────────────────────────┤
│          │      Title in serif                  23   │    │ Title in serif      (♡)│
│ Shortcuts│      TL;DR, two lines, muted…       (▭)   │    │ TL;DR two lines…     17│
│ Dark mode│      1/9   2 min read               (☆)   │    │ 1/12  3 min read    (▭)│
│          │                                     (⇪)   │    │                     (☆)│
└──────────┴──────────────────────────────────────────┘    │ Feed Explore Flow Lib Set│
            black stage tinted with the paper's colour      └────────────────────────┘
```

- A fixed layer above the normal page. It covers the main column and the right rail; the left rail stays on desktop and the bottom tab bar stays on phones.
- The background is black with two soft radial gradients in the current paper's colours, so the whole screen takes on the paper's hue.
- Vertical scroll-snap, one section per paper, each 100% tall.
- The content column's width is derived from the viewport height — `min(100cqw, (100cqh − reserve) × 0.8)` — so the slide always fits vertically with room for the caption.

| Part | Detail |
|---|---|
| Header (58 px) | Back chevron, 32 px avatar tile, name and "Authors in Topic", speaker toggle, more button. |
| Carousel | The same component as the Feed, with a 14 px radius and a deep shadow from 768 px. |
| Caption block | Title in serif 18 px and TL;DR at 13 px, each clamped to two lines. The whole block is one button; clicking expands the TL;DR in place. Then the slide counter and read time. |
| Action rail | A vertical stack on the right of 40 px translucent-white circles: Like and Comments with counts, Save, Share. |

The speaker toggle plays generative ambient music synthesised in the browser from the paper's id (see `architecture.md`). It is off by default and global across reels. It could not be heard in the headless capture.

Loading state: a plain black stage with a small centred spinner ring.

### 4.5 Library (`/saved`)

The navigation label is "Library"; the page heading is "Saved". Three tabs in the same underline style as the Feed tabs, stretched to equal thirds on phones.

| Tab | Empty state |
|---|---|
| Collections | A two-column grid whose only cell is a dashed-outline square with "+" and an inline text input, placeholder "New collection". |
| Liked | "No liked papers yet" / "Double-tap any slide to like a paper." |
| Recently read | "Nothing read yet" / "Papers you swipe through appear here." |

From the code, a populated collection tile is a 2×2 mosaic of the cover papers' colours with the name and a count beneath. Populated states were not reached.

### 4.6 Settings (`/settings`)

One scrolling form with no sub-pages.

```
Settings                          (serif 34)
0 read, 0 liked, 0 saved. Your reading stays on this device's guest profile.

Account                           (17 semibold)
Sign in to save papers and download slides. Your comments, likes and history
on this device move to your account.
[ Sign in with Google ]

Your name
Shown on your comments.
[ calm-posterior-956           ] [ Save ]

Topics
Tap once to follow, twice to mute, a third time to reset.
(•Agents)(•Reasoning)(•Architectures)… 14 chips, wrapping

Feed
Open the app on     [ For you | Trending | Fresh | Topics ]
Default order       [ Default | Newest | Shortest | Deepest ]
Hide papers I've already read                              ( o )
Anything you swiped past slide 2 leaves your feed

Appearance          [ Match system | Dark | Light ]

Privacy  Terms
InstaXiv is an independent project, not affiliated with or endorsed by arXiv…
```

| Control | Implementation |
|---|---|
| Topic chip | Pill with an 8 px coloured dot. Three states cycled by repeated taps: neutral → follow (solid black) → mute (muted text with strikethrough). State is announced in the label ("Agents: neutral"). |
| Segmented control | Grey pill track; the selected segment is a pill in the page background colour with a soft shadow and semibold text. `role="radiogroup"`. |
| Switch | 44×26 px track with a 20 px knob. A visually hidden checkbox drives it and the whole row is the label. |
| Name field | Grey rounded input pre-filled with a generated handle; the Save pill sits at 30% opacity until edited. |

Every control saves immediately; there is no form-level save button.

### 4.7 Legal pages and "not found"

- `/privacy` and `/terms` use the same shell including the right rail: a serif `<h1>`, "Last updated 1 December 2026", sans section headings and short plain-language paragraphs.
- **There is no 404 page.** An unknown address shows a blank frame and about 1.5 seconds later lands on the Feed, with no message, illustration or link.

---

## 5. The slide system

This is the signature of the product and the part most worth copying.

### 5.1 Frame

```
div.slide-cq                      aspect-ratio 4/5; container-type: inline-size
  div.slide.ground-{deep|paper|paper-2}.t-{type}   palette set as inline custom properties
    svg.cover-art                 cover only; top 64%
    header.folio                  section label left, "2/9" right
    div.slide-body > div.slide-fit
    footer.slide-foot             "InstaXiv" wordmark left, arXiv id in mono right
```

- Padding is `6cqw 7.4cqw 5cqw`. Every dimension inside a slide is in `cqw` (1% of the slide's width).
- *(Inferred)* the design canvas was 1080×1350: cover art uses a `0 0 1080 860` viewBox and exports are 1080×1350.
- A film-grain texture sits on every slide: a 220 px inline SVG noise pattern blended with `soft-light` at 0.55 on dark grounds and `multiply` at 0.14 on light ones.
- Auto-fit: `.slide-fit` scales its content by a `--s` variable that JavaScript lowers (floor 0.7, up to five passes) until nothing overflows.

### 5.2 Palettes

Each slide receives six colours as inline CSS custom properties.

| Role | Use |
|---|---|
| `--deep` | Dark ground and inverted blocks |
| `--paper` | Light ground; text on deep |
| `--ink` | Text on paper (always equal to deep) |
| `--glow` | Bright accent on deep: kicker, hero number, primary pill |
| `--mark` | Saturated accent on paper: step numerals, takeaway, arrows; also the topic dot |
| `--haze` | Radial glow and cover-art shapes |

| Palette | deep / ink | paper | glow | mark | haze | Topics |
|---|---|---|---|---|---|---|
| midnight (default) | `#0A1440` | `#ECEEF4` | `#A9C1FF` | `#2F4FD8` | `#3B4FA8` | Architectures, Language |
| oxblood | `#3A0A15` | `#F4EBE9` | `#FFB3A0` | `#B02A2A` | `#8A2436` | Generative models |
| forest | `#0B3024` | `#E9F0EB` | `#9EEBC0` | `#127A4B` | `#2B6B4F` | RL & post-training |
| aubergine | `#28102F` | `#F1EBF2` | `#F2B2FF` | `#8B2DA3` | `#6A3478` | Agents, Reasoning |
| saffron | `#2A1C03` | `#F5F0E1` | `#FFCD4D` | `#9A6300` | `#7A5512` | Inference & systems |
| lagoon | `#052D31` | `#E7F0EF` | `#86E6DA` | `#0B7C74` | `#1F6A66` | Multimodal, Vision |
| graphite | `#16171B` | `#EDEDEA` | `#E9DDC2` | `#7A6236` | `#4A4C55` | Scaling & theory |
| copper | `#2C1207` | `#F4ECE6` | `#FFB98A` | `#AD521A` | `#7E3E1D` | Training & fine-tuning, Robotics |
| indigo | `#191245` | `#EDECF6` | `#CBBEFF` | `#5A43D6` | `#463A94` | Alignment, Interpretability |

Slides are theme-independent: they look the same in light and dark mode.

The palette also colours app chrome through inline styles: the topic dot (`mark`), the post avatar tile (`deep` background, `glow` letter), the rail thumbnail (a `glow` → `deep` gradient), collection mosaic cells and the Flow backdrop.

Equation legend accents: amber `#ffc76e`, cyan `#7fd6ff`, emerald `#82e8ae`, rose `#ff93b4`, violet `#c9aeff`.

### 5.3 The eight templates

| Template | Ground | Folio label | Content |
|---|---|---|---|
| `cover` | deep | kicker pill (sub-topic) | Generative art in the top half; a large serif headline phrased as a question or claim; optional oversized hero number in the glow colour with a small label; rule; italic paper title; byline, venue or date, slide count and read time |
| `contrast` | paper | "Before and after" | Serif heading; a dashed-outline "before" box; a solid deep "after" box with a drop shadow; an italic accent-coloured takeaway line |
| `figure_spotlight` | paper | "Figure N, from the paper" | Serif heading; the paper's own figure on a near-white rounded plate with a round zoom badge; serif caption |
| `equation_spotlight` | deep | "The equation" | Rendered math on a faint graph-paper grid with colour-coded variables; an italic explanatory sentence; a legend mapping each coloured symbol to a plain-language meaning |
| `mechanism_steps` | paper | "How it works" | Numbered steps with large thin serif numerals joined by a vertical hairline; bold step title and two or three lines of body |
| `benchmark_table` | paper | "Results" | Compact table with direction arrows in the column heads; the proposed method's row inverted to a deep fill with a delta badge ("+2.0 BLEU"); a footnote |
| `limitations` | paper-2 (tinted) | "The catch" | Diamond-bulleted list with bold lead-ins; a deep inset box "Best used when …" |
| `outro_actions` | deep | "Takeaways" | "Why it matters" with three em-dash bullets in serif; a pill row: **Read the PDF** (filled), Code, arXiv page, Copy BibTeX, Share carousel |

Every deck seen starts with `cover` and ends with `outro_actions`. Decks ran from 6 to 16 slides and 2 to 4 minutes.

**Cover art** is inline SVG tinted by the palette, in six styles chosen by topic: concentric orbits with a glowing core, a halftone dot field, a quarter-circle tile mosaic, topographic contour lines, horizon bands and a pixel lattice. It is generated deterministically from the arXiv id, so the same paper always gets the same art. No photography or stock art is used anywhere.

**Figures** always sit on a `#fdfdfc` plate in both themes, with `object-fit: contain`. Images wider than 1.6:1 switch to a full-width plate.

### 5.4 Slide type scale

Sizes are in `cqw`; the pixel column is the size at the 520 px Feed width.

| Element | cqw | px @520 | Style |
|---|---|---|---|
| Hero number | 13 | 67.6 | serif 300, line-height 0.82, glow colour |
| Cover headline (five steps by length) | 11 / 9.6 / 9 / 8.4 / 7.5 | 57–39 | serif 400, line-height 1, balanced wrap |
| Step numeral | 9.6 | 49.9 | serif 300, mark colour |
| Slide heading | 6.3 | 32.8 | serif 400, line-height 1.05, balanced wrap |
| Equation | 5.3 (4.3, 3.5 when long) | 27.6 | KaTeX |
| Takeaway bullet | 4.8 | 25.0 | serif, line-height 1.24 |
| "After" text | 3.95 | 20.5 | serif, line-height 1.3 |
| Step title | 3.9 | 20.3 | sans 600 |
| Caption / callout | 3.75 | 19.5 | serif, line-height 1.36 |
| Body text | 3.35 | 17.4 | sans, line-height 1.42 |
| Folio numeral | 3.1 | 16.1 | serif, tabular |
| Pill | 2.85 | 14.8 | sans 500 (650 when primary) |
| Kicker | 2.6 | 13.5 | sans 500, glow colour |
| Folio label | 2.55 | 13.3 | sans |
| Foot line | 2.2 | 11.4 | opacity 0.46; id in mono |

The headline size steps down by character count: up to 40 characters uses the largest, up to 60 the next, then 78, and so on.

---

## 6. Overlays

One container pattern serves all of them: `role="dialog" aria-modal="true"` with a label, a serif 22 px title, a close button, and a full-screen backdrop that is itself a close button (55% black with a 2 px blur).

- **From 768 px:** a centred card, 440 px max width, 22 px radius, heavy shadow.
- **Below 768 px:** a full-width bottom sheet with 22 px top corners, a 40×4 px grab handle, an 86 dvh maximum height and safe-area bottom padding.
- Rows are 15 px text with a 36 px circular grey icon chip, an optional 13 px muted subtitle, a grey hover fill and a 12 px radius.

| Overlay | Trigger | Contents |
|---|---|---|
| **More options** | ··· on a post or reel | Title is the paper title. "Read the PDF" · "Open the code" · "Copy BibTeX" · divider · "Not interested — Hide this paper and show fewer like it" · "Mute Architectures — Change this any time in Settings" · "Flag an inaccuracy — Wrong number, bad figure or broken math" (red) |
| **Share** | share icon | "Slide 1 of 9. Links open straight to this slide." · "Copy link to this slide" · "Share to an app" · "Download this slide — 1080 × 1350 PNG, ready for X, LinkedIn and other social feeds" · "Download the whole carousel — 9 PNGs in a ZIP" |
| **Comments (N)** | bubble icon | Rows: round coloured avatar with an italic initial, generated handle, relative time, a "Slide 3" chip, text, Reply, Report, a small heart. A composer is pinned at the bottom with a toggle chip "On slide 1" and a Post button. Footnote: "Commenting as steady-sampler-427. Change your name". |
| **Sort and filter** | sliders icon | **Order** (single-select rows): Default for this tab · Newest first · Most trending · Shortest first · Deep dives first. **Published** (pill group): Today · 7 days · 30 days · All time. **Show** (switches): "Only papers with code" · "Hide papers I've read". A full-width black "Done". |
| **Keyboard shortcuts** | rail "Shortcuts" or `?` | Key pairs drawn as small grey mono keycaps. |
| **Sign in** | star as a guest | "Sign in with Google to save papers to your library." · "Continue with Google" · "Not now" |
| **Figure lightbox** | Space, or click a figure | Near-black full-viewport overlay; the slide heading in serif top-left with "Click or pinch to zoom."; the figure large on a white rounded card; the caption centred beneath. |
| **Toast** | e.g. Copy link | An inverted pill ("Link copied") at bottom centre, with an optional action button such as Undo or Change. Shows for 2.6 s, or 5 s with an action. |

Behaviour worth noting:

- Sort and filter applies live — the feed behind the backdrop changes before "Done" is pressed.
- The comment composer's slide chip follows the carousel position, so comments attach to the slide being viewed.
- Guests get a generated handle that differs per device ("calm-posterior-956", "swift-embedding-619").

---

## 7. Design tokens

### 7.1 Styling approach

One stylesheet, in three parts:

| Part | Share | What it is |
|---|---|---|
| Tailwind CSS v4.3.5 utilities | 45.5% | All app chrome. Mobile-first, `md:` dominant, many arbitrary pixel values (`text-[14.5px]`, `rounded-[9px]`). |
| KaTeX 0.19.1 | 35.0% | Math fonts and layout. |
| Hand-written CSS | 19.5% | Tokens, keyframes, the slide system and the reel layout, as flat semantic class names (`.slide`, `.kicker`, `.plate`, `.bench-row`, `.pill`). Unlayered, so it beats any utility. |

No CSS Modules, no CSS-in-JS and no component library. Interactive state is expressed with ARIA attributes (`aria-current`, `aria-pressed`, `aria-checked`) plus utility strings swapped in JavaScript.

### 7.2 App colour tokens

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#fff` | `#07090f` | Page background; text on inverted controls |
| `--fg` | `#000` | `#eef0f5` | Primary text; fill of primary buttons, selected chips, tab underline, toast |
| `--fg-2` | `#3a3a40` | `#c3c7d2` | Secondary body text |
| `--muted` | `#6e6e76` | `#868b99` | Meta text, inactive tabs, placeholders (the most-used colour utility) |
| `--line` | `#00000017` | `#d6deff1a` | Hairlines |
| `--surface` | `#f5f5f6` | `#10131c` | Cards, stat tiles, skeleton base |
| `--surface-2` | `#ececee` | `#191d28` | Inputs, segmented track, hover fill, keycaps |
| `--sheet` | `#fff` | `#10131c` | Sheet and dialog background |
| `--heart` | `#e5484d` | same | Notification dot, errors, destructive actions |
| `--vote` | `#3550e8` | `#a9c1ff` | Liked state, small accent badge |
| `--focus` | `#3d6bff` | same | Focus ring; comment "Post" button |

Three things to know:

- **The liked heart turns blue (`--vote`), not red.** `--heart` is reserved for alerts and destructive actions. The double-tap heart burst is white.
- Translucency is done with `color-mix(in oklab, var(--fg) 20%, transparent)`, used 88 times. Tailwind's default colour palette is absent.
- The dark background is a very dark blue-black, not pure black.

### 7.3 Dark mode mechanism

1. `data-theme="dark"` or `"light"` on `<html>`. There is no `prefers-color-scheme` query in the CSS.
2. The server always renders `data-theme="dark"`.
3. An inline script in `<head>` corrects it before first paint:

```html
<script>(()=>{try{const t=localStorage.getItem('ag-theme')||'system';const d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){document.documentElement.dataset.theme='dark'}})()</script>
```

4. The setting is `system` (default), `dark` or `light`, changeable from the rail, the phone top bar or Settings.
5. The `theme-color` meta tags are media-driven, so a manual override that disagrees with the operating system leaves the browser's own chrome on the system colour.

### 7.4 Typography

| Role | Family | Used for |
|---|---|---|
| Display | **Newsreader** (variable: weight 200–800, optical size 6–72, roman and italic) | Wordmark, page titles, section headings, stat numerals, sheet titles, empty states, avatar initials; every slide headline, numeral and callout |
| Interface | **IBM Plex Sans** (400, 500, 600) | All app UI and body text |
| Slide body | **Hanken Grotesk** (variable 100–900) | Sans text inside slides only |
| Identifiers | **IBM Plex Mono** (400, 500) | arXiv ids, slide counters, keycaps, tile badges |
| Math | KaTeX fonts | Equations |

All four are self-hosted with `font-display: swap`, split by Unicode subset, and paired with size-adjusted fallback faces to prevent layout shift:

| Fallback for | Local font | size-adjust | ascent / descent |
|---|---|---|---|
| Newsreader | Times New Roman | 105.48% | 69.68% / 25.12% |
| Hanken Grotesk | Arial | 100.94% | 99.07% / 30.02% |
| IBM Plex Sans | Arial | 101.17% | 101.32% / 27.18% |
| IBM Plex Mono | Arial | 134.59% | 76.16% / 20.43% |

Newsreader's optical-size axis is set explicitly: 72 for the wordmark and large headlines, 36 for takeaways, 24 for the "after" text, 18 for callouts.

**App type scale** — arbitrary pixel sizes with half steps; 14 px and 15 px dominate.

| Size | Style | Used for |
|---|---|---|
| 34 px | serif 400, line-height 1, tracking −0.015em | Page titles |
| 30 px | serif, tabular numerals | Rail stat numerals |
| 26 px | serif, tracking −0.01em | Rail heading |
| 25 / 22 px | serif 600, tracking −0.028em | Wordmark (desktop / phone) |
| 22 px | serif, line-height 1.25 | Sheet title |
| 18 px | serif, line-height 1.2 | Reel title |
| 17 px | sans 600 | Settings section headings |
| 15 px | sans 400 / 600 | Nav labels, inputs, menu rows, large buttons |
| 14.5 px | sans | Tabs, comments |
| 14 px | sans 400 / 600 | Default small body, buttons, captions |
| 13.5 px | sans | Chips, segmented control |
| 13 px | sans | Helper text |
| 12.5 / 12 px | sans or mono | Meta, footers, tags, counters |
| 11.5 / 11 px | sans | Timestamps, badges |
| 10.5 px | sans | Bottom tab labels |

Weights: 600 at 30 places, 500 at 10, and **no 700 anywhere**. Tracking is only ever −0.01em or −0.015em.

### 7.5 Space, shape and depth

- **Spacing base:** 4 px. Most used: 12 px horizontal gutter on phones (removed from 768 px), 10 px vertical padding, 8–12 px gaps.
- **Radii:** full pills for chips and buttons (60 uses); 12 px for nav items, inputs and rows; 16 px for cards and tiles; 22 px for sheets; 10 px for media from 768 px (square on phones); 14 px for the Flow slide; 9 / 8 / 7 px for avatar and logo tiles, which are rounded squares, not circles.
- **Borders:** 1 px solid `--line` everywhere. Dashed borders mark "new item" affordances.
- **Shadows:** app chrome is flat. Shadows appear only on the selected segment and switch knob (small), carousel arrows (medium), and sheets, toasts and the lightbox (large). The Flow slide has a deep `0 30px 80px -30px rgba(0,0,0,0.75)`.
- **Blur:** fixed bars use `backdrop-blur` at 24 px over an 85–90% opaque background; arrows and badges use 8 px; the dialog scrim uses 2 px.
- **Layers (z-index):** 10 carousel progress and arrows · 20 heart burst · 30 sticky sub-headers · 40 top bar, rail, tab bar · 45 Flow · 50 sheet · 60 toast · 70 lightbox.

### 7.6 Breakpoints

| Query | Rules | Effect |
|---|---|---|
| 768 px (`md`) | 40 | The main one: phone chrome becomes the rail, gutters drop, media gets rounded corners, sheets become dialogs, carousel arrows appear |
| `(hover: hover)` | 19 | Gates every hover style, so touch devices never get stuck hovers |
| 1280 px (`xl`) | 5 | Rail widens from 76 to 248 px with labels |
| 1024 px (`lg`) | 4 | Right rail appears |
| `@container (height ≤ 720px)` | 5 | Flow compacts on short viewports |
| `prefers-reduced-motion` | 1 | Global kill switch |

Viewport units are `dvh` throughout, never `vh`. Safe-area insets are applied at the bottom only (tab bar, main padding, toast, sheet, lightbox).

### 7.7 Motion

Default transition: 150 ms, `cubic-bezier(.4, 0, .2, 1)`, almost always on colour.

| Animation | Timing | Effect |
|---|---|---|
| Sheet entrance | 0.32 s, `cubic-bezier(.2, .9, .25, 1)` | Slides up from 100% |
| Backdrop / lightbox | 0.2 s ease-out | Fade in |
| Toast | 0.24 s, same curve as sheets | Rises 12 px and fades in |
| Like / save "pop" | 0.32 s, `cubic-bezier(.3, 1.6, .5, 1)` | Scale 1 → 1.22 → 1 with overshoot |
| Heart burst | 0.9 s, `cubic-bezier(.2, .8, .2, 1)` | An 88 px white heart springs in, holds, then fades while rising |
| Skeleton shimmer | 1.6 s linear, infinite | Background sweep |
| Progress segment | 0.2 s | Colour change |
| Explore tile hover | 0.5 s | Scale to 1.03 |
| Slide and reel change | browser scroll-snap | Native |

There are no exit animations, no view transitions and no scroll-driven animations. There are no `:active` styles; press feedback comes from state changes and the pop animation.

### 7.8 Icons and imagery

- **Icons:** about 30 hand-drawn inline SVGs — no icon library. 24×24 viewBox, `stroke="currentColor"`, **stroke width 1.7**, round caps and joins. Active navigation items use a filled twin. Sizes: 24 px navigation, 25 px like and save, 22 px bottom tabs, 19 px search, 88 px heart burst.
- **App icon:** a rounded square in `#0A1440` with a pale radial glow at top right, an italic lowercase chi (χ) in `#F4F4EF`, and three pill dashes beneath — a miniature carousel progress bar.
- **Images:** only the logo and paper figures. Figures are WebP, lazy-loaded, with descriptive alt text.

### 7.9 Interaction states

| State | Treatment |
|---|---|
| Focus | A global `:focus-visible` rule: 2 px solid `--focus` outline, 2 px offset, 6 px radius |
| Hover | Neutral controls get a `--surface-2` fill; muted text goes to full contrast; chips darken their border |
| Selected | Inverted — `--fg` background with `--bg` text. Segments use the page background plus a small shadow. Tabs get semibold text and a 2 px underline. |
| Disabled | Opacity 30–60% |
| Text selection | No custom colour; slides set `user-select: none` |
| Scrollbars | Not themed; hidden on carousels, chip rows and equations |
| Tap highlight | Transparent |

---

## 8. Component recipes

Utility strings are the site's own. Spacing `n` is n × 4 px; `bg-X/NN` is a `color-mix` at NN%.

**Buttons**

| Variant | Classes |
|---|---|
| Primary | `rounded-full bg-fg px-5 py-2.5 text-[14px] font-semibold text-bg disabled:opacity-30` |
| Primary, full width | `w-full rounded-full bg-fg py-3 text-[15px] font-semibold text-bg disabled:opacity-50` |
| Tonal | `rounded-full bg-surface-2 px-5 py-2 text-[14px] font-semibold` |
| Outline | `rounded-full border border-line px-4 py-2 text-[14px] hover:bg-surface-2` |
| Destructive | `w-full rounded-full bg-heart py-3 text-[15px] font-semibold text-white disabled:opacity-40` |
| Icon | `rounded-full p-2 hover:text-muted` |

**Chips**

| Variant | Classes |
|---|---|
| Filter chip | `shrink-0 rounded-full border px-3.5 py-1.5 text-[13.5px] transition-colors` + selected `border-fg bg-fg text-bg` / idle `border-line hover:border-fg/40` |
| Rail topic chip | `flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[13px] hover:border-fg/40` + an 8 px dot coloured inline |
| Keycap | `min-w-7 rounded-md border border-line bg-surface-2 px-2 py-0.5 text-center font-mono text-[12px]` |
| Code badge | `shrink-0 rounded-[5px] border border-line px-1.5 text-[11px] font-medium text-muted hover:text-fg` |

**Navigation**

- Rail item: `flex items-center gap-4 rounded-xl p-3 text-[15px] transition-colors hover:bg-surface-2`, label `hidden xl:inline`.
- Bottom tab: `flex h-[56px] flex-1 flex-col items-center justify-center gap-[3px]`, label `text-[10.5px] leading-none`.
- Underline tab bar: `sticky top-[52px] z-30 border-b border-line bg-bg/85 backdrop-blur-xl md:top-0`; indicator `absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-fg`.

**Form controls**

- Search field: `flex items-center gap-2.5 rounded-xl bg-surface-2 px-3.5 py-2.5` wrapping a transparent `text-[15px]` input.
- Segmented control: track `flex rounded-full bg-surface-2 p-1`; segment `flex-1 rounded-full px-2 py-2 text-[13.5px]` + selected `bg-bg font-semibold shadow-sm`.
- Switch: `relative h-[26px] w-[44px] rounded-full bg-fg/20 peer-checked:bg-fg`, with a 20 px knob that translates 18 px.

**Sheet**

```
overlay   fixed inset-0 z-50 flex items-end justify-center md:items-center
scrim     fade-in absolute inset-0 bg-black/55 backdrop-blur-[2px]
panel     sheet-in relative max-h-[86dvh] w-full overflow-y-auto rounded-t-[22px] bg-sheet
          pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl md:max-w-[440px] md:rounded-[22px]
grabber   mx-auto mt-2.5 h-1 w-10 rounded-full bg-fg/20 md:hidden
title     font-serif text-[22px] leading-tight tracking-[-0.01em]
```

**Toast:** `toast-in absolute left-1/2 flex max-w-[92vw] items-center gap-4 rounded-full bg-fg py-2.5 pl-5 pr-2.5 text-[14px] text-bg shadow-2xl`.

**Carousel**

```css
.track           { display: flex; overflow-x: auto; scroll-snap-type: x mandatory;
                   overscroll-behavior-x: contain; touch-action: pan-x pan-y; scrollbar-width: none; }
.track > .cell   { flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always; }
.slide-cq        { aspect-ratio: 4 / 5; container-type: inline-size; }
```

The progress bar is absolutely positioned 3.2% from each side and 1.6% from the top; its "on" colour is set inline to the slide's paper or ink colour.

**Flow column**

```css
.reel-col { --reserve: 290px; width: min(100cqw, calc((100cqh - var(--reserve)) * .8)); }
@container (height <= 720px) { .reel-col { --reserve: 200px; } }
```

**Skeleton and empty state:** `.skeleton` plus a shape utility (`aspect-[4/5] w-full md:rounded-[10px]`); empty states are `px-6 py-16 text-center` with a serif `text-2xl` line, a muted 14 px line and an optional primary pill.

The complete token block and component CSS are in `../instaxiv/rebuild-kit.css`.

---

## 9. Interaction design

### 9.1 Input map

| Input | Feed and permalink | Flow |
|---|---|---|
| `L` / `H`, `→` / `←` | next / previous slide | next / previous slide |
| `J` / `K`, `↓` / `↑` | next / previous paper | next / previous reel |
| `Space` | zoom the figure on a figure slide | same |
| `S` | save to Reading List | same |
| `O` | open the PDF | same |
| `M` | — | toggle sound |
| `?` | open the shortcuts dialog | same |
| `Esc` | close overlay | history back |
| Click ‹ › | slide change, from 768 px only | same |
| Tap a slide | open that paper in Flow at that slide | — |
| Double-tap a slide | like, with a heart burst at the tap point | same |
| Swipe horizontally / vertically | slide change / scroll | slide change / reel change |
| Pinch | zoom the figure in the lightbox | — |

Seen working in the browser: `L`, `J`, `→`, `↓`, `Space`, `?`, `Esc`, Tab focus and the arrow buttons. The rest come from the shortcuts dialog, the code and the CSS; touch gestures could not be driven by the capture tool.

### 9.2 Feedback patterns

- **Optimistic updates.** Likes toggle and count instantly, and revert with a toast only on failure.
- **Undo instead of confirm.** "Not interested" and "Mute topic" act immediately and offer Undo in the toast.
- **Confirm only for the irreversible.** Deleting an account requires typing `DELETE`.
- **Deferred sign-in.** Liking and commenting offer sign-in once per session and then proceed as a guest. Saving and downloading require it.
- **Live filters.** Changes apply behind the sheet before it is dismissed.

### 9.3 Loading, empty and error states

| State | Treatment |
|---|---|
| Feed loading | Skeleton post with shimmer |
| Explore loading | 3×3 grey shimmer tiles under the already-rendered search field |
| Library loading | Two grey rounded squares |
| Flow loading | Black stage, small spinner |
| End of feed | "You're all caught up … New papers land each weekday morning" |
| Empty library tabs | A serif line plus a sentence that teaches the gesture |
| No search results | "No papers match "…"" plus a suggestion |
| Unknown address | No UI at all (see 4.7) |

---

## 10. Content and microcopy

Tone: plain, specific and lightly editorial; never salesy. Short declaratives, no exclamation marks, numbers stated exactly.

| Where | Real text |
|---|---|
| Browser title | "InstaXiv – Read the latest AI papers in minutes" |
| Cover headlines | "What changes when AI stops waiting for a research task?" · "Passing tests isn't the same as ready to merge" · "Drop recurrence entirely. Attention alone translates better and trains faster." |
| Hero stats | "28.4 — BLEU on WMT14 English to German" · ">450× faster — per-home sample time vs Infinigen, same briefs" |
| Slide section labels | "Before and after" · "The equation" · "How it works" · "Results" · "The catch" · "Takeaways" |
| Hedged summaries | "…the paper reports no deployed-market evaluation." |
| Status lines | "No new papers today. Best of the week" |
| Settings | "Tap once to follow, twice to mute, a third time to reset." · "Your reading stays on this device's guest profile." |
| Attribution | "InstaXiv is an independent project, not affiliated with or endorsed by arXiv or Cornell University." |

Patterns *(inferred)*:

- A headline is a curiosity question or a blunt claim, with one number per cover.
- Every deck follows the same arc: hook → before/after → figure → equation → mechanism → results → the catch → takeaways and links. Limitations are a first-class slide.
- Read time always sits next to the slide count.

A flaw seen: raw LaTeX leaks into some titles ("$\nabla$PO").

---

## 11. Accessibility

**Done well**

- Landmarks: the rail is `complementary` containing `navigation "Main"`; there is a `main`; phones get a header plus a bottom `navigation`.
- Every icon-only control has an accessible name. Toggles expose `aria-pressed`; current nav items expose `aria-current="page"`.
- Carousel semantics: `aria-roledescription="carousel"` labelled with the paper title; each slide is a group "1 of 9"; off-screen slides are `aria-hidden`.
- Dialogs are labelled and modal, close on Escape, and their backdrop is a real button.
- A visible 2 px blue focus ring; hover-only carousel arrows also appear on keyboard focus.
- Toasts go through an `aria-live="polite"` region.
- Figures have descriptive alt text ("Figure 1: Encoder and decoder, built only from attention and MLPs").
- Topic colour is always paired with a text label.
- A global reduced-motion rule collapses CSS transitions and animations.

**Gaps**

- **The carousel ignores reduced motion.** With the preference set, screenshots still caught slides mid-travel. *(Inferred)* the slide change is a smooth scroll, which the CSS rule does not cover.
- Feed and Library tabs are plain buttons in a `<nav>`, not a `tablist` with `tab` and `tabpanel` roles.
- The heading outline is noisy: each cover is an `<h2>` and inner slides use `<h3>` and `<h4>`, so a long feed yields dozens of headings. The two `<aside>`s are unlabelled.
- Explore tiles expose their entire miniature slide text to assistive technology in addition to the label.
- Below 768 px there are no slide buttons; people who cannot swipe depend on a keyboard.
- Small muted text: 11.5 px timestamps, 12 px disclaimers and low-opacity slide footers (a contrast impression; not measured).
- Slide text cannot be selected or copied.

---

## 12. Responsive behaviour

| Width | Left nav | Top bar | Bottom bar | Right rail | Carousel | Overlays |
|---|---|---|---|---|---|---|
| 390 | — | 52 px | 5 tabs | — | full-bleed, square corners, swipe only | bottom sheets with a handle |
| 820 | 76 px icons | — | — | — | 520 px, rounded, hover arrows | centred 440 px cards |
| 1100 | 76 px icons | — | — | 320 px | same | same |
| 1440 | 248 px with labels | — | — | 320 px | same | same |

Explore stays three columns at every width. Flow keeps the left rail on desktop and the tab bar on phones, and covers everything else.

---

## 13. Critique

**What works**

1. One content unit shown through three lenses, so learning one teaches all three.
2. Slides as real HTML scaled by container queries: crisp at any size, themable per paper, accessible, and thumbnails come for free.
3. Borrowed muscle memory — story progress segments, the heart/comment/share row, vertical reels — needs no instruction.
4. Research-specific affordances on top of the social skeleton: Read the PDF, Copy BibTeX, Open the code, Flag an inaccuracy, comments anchored to a slide, and "The catch" slide.
5. Neutral chrome with content-derived colour: the app never competes with the slides.
6. Honest status and empty-state copy.
7. A keyboard layer for desk reading.

**Friction**

1. The permalink has no detail layout. A visitor from a shared link sees the home feed with "For you" selected and no cue beyond the paper being first.
2. Flow's Back and Escape rely on browser history; arriving by deep link leaves nowhere to go back to.
3. No 404 page — a blank flash, then a silent bounce to the Feed.
4. Naming drift: "Library" (nav), "Saved" (heading), "Reading List" (shortcut) and "collections".
5. A star for save beside a heart for like reads as two "I like this" symbols.
6. Saving is gated behind sign-in while liking and commenting are not, and the gate appears only after the click.
7. Tab state and search text are not in the URL, so a filtered view cannot be shared or restored with the back button.
8. Explore "Everything" stops at 120 with no sign of more or of an end.
9. The topic follow/mute cycle is invisible until tried, and its instructions live only in Settings.
10. The right rail is the same everywhere — useful on the Feed, redundant on Settings and legal pages.

---

## 14. Patterns to copy

1. **A three-zone shell that collapses by breakpoint:** fixed left rail (248 px → 76 px icons → bottom tab bar under 768 px), a fixed 520 px content column, and a sticky 320 px context rail from 1024 px.
2. **A container-query slide system:** a 4:5 frame with `container-type: inline-size`, all slide typography in `cqw`, a small fixed set of templates, a shared folio and foot frame, and a six-variable palette per item.
3. **A scroll-snap carousel** with story-style progress segments, a mono counter in the action row, hover and focus arrows on pointer devices, pure swipe on touch, and only the current slide ±1 rendered.
4. **Reels from the same component:** a vertical mandatory-snap stack, a height-derived column width, a content-tinted black stage, and a floating circular action rail.
5. **A poster wall:** a three-column grid of live mini-covers with a count badge, a sticky search field that also accepts a source URL, and single-select topic chips reflected in the query string.
6. **One overlay primitive:** bottom sheet on phones, centred card on desktop, blurred click-to-close backdrop, serif title, icon-chip rows with one-line subtitles.
7. **Guest identity with deferred sign-in:** a device cookie, a generated friendly handle, and an account prompt only at the moment of saving.
8. **Editorial restraint:** serif, sans and mono each with one job; monochrome chrome; skeletons that mirror the final layout; status sentences that explain why the feed looks the way it does today.

---

## 15. What could not be seen

- **Changed states of anything that writes to the server.** The site refuses writes from automated browsers (`403 "Not available to automated clients."`), so followed or muted topic chips, saved feed defaults, a liked heart, a posted comment and collections were never seen in their changed state. Their styling above comes from the CSS and code.
- **A populated Library.** Saving requires Google sign-in, which was not attempted.
- **Touch gestures** — swipe, double-tap to like, pinch to zoom. Their existence comes from microcopy, CSS and code.
- **Flow audio**, the PWA install flow, the native share sheet and PNG/ZIP downloads.
- **Hover states** beyond those left behind by a click.
- `/admin` was not visited, as `robots.txt` disallows it. About 30 utility classes in the stylesheet have no use on the public pages and probably belong to it.

---

## 16. Screenshots

All in `../instaxiv/screenshots/`. Contact sheets first:

| File | Shows |
|---|---|
| `sheet-attention-slides-clean.png` | All nine slides of "Attention Is All You Need" — every template |
| `sheet-mobile-1.png` | Phone: Feed top, Feed scrolled, More options bottom sheet, Topics tab |
| `sheet-mobile-2.png` | Phone: Explore, Flow slide 1, Flow slide 2, Library |
| `sheet-mobile-3.png` | Phone: Settings top and bottom |
| `sheet-mobile-dark.png` | Phone, dark: permalink, Share, Comments, Sort and filter, Explore |
| `sheet-loading-desktop.png`, `sheet-loading-mobile.png` | Skeletons for every page |
| `sheet-explore-search.png` | Explore: search results, empty state, arXiv-URL paste, a topic |
| `sheet-filter-toast-legal.png` | Sort and filter set, filtered feed with the red dot, toast, Privacy |
| `sheet-bp1100.png`, `sheet-bp820.png` | Intermediate breakpoints |
| `sheet-attention-slides-1-9.png` | The carousel caught mid-transition with reduced motion requested |

Individual desktop frames (1440×900):

| File | Shows |
|---|---|
| `home-desktop__settle.png` | Feed, first paint complete |
| `home-d__s03_slide2.png`, `home-d__s05_slide3.png` | Contrast and equation slides with hover arrows |
| `home-d__s07_caption_open.png` | Caption expanded with the abstract card |
| `home-d__s09_options_open.png` | More options dialog |
| `home-d2__a03_share_open.png` | Share dialog |
| `home-d2__a06_comments_open.png` | Comments dialog with composer |
| `home-d2__a09_filter_open.png` | Sort and filter dialog |
| `home-d2__a12_shortcuts_open.png` | Keyboard shortcuts dialog |
| `home-d2__a15_trending_loaded.png`, `home-d2__a19_topics_loaded.png` | Trending and Topics tabs |
| `home-d2__a21_dark_on.png` | Feed in dark mode |
| `explore-d__e01_settle.png`, `explore-d__e07_arch_settled.png` | Explore: Everything and Architectures |
| `paper-d__p01_top.png` | Paper permalink |
| `keys__q07_zoom.png` | Figure lightbox |
| `keys__q28_focus.png` | Keyboard focus ring |
| `flow-d__f01_settle.png`, `flow-d__f03_after_right.png` | Flow: first reel, second slide |
| `flow2__g03_caption_open.png`, `flow3__h16_opts_open.png` | Flow: caption expanded, More options |
| `misc-d__v01_saved_empty.png` | Library, empty |
| `misc-d__v03_settings_top.png`, `…v05_settings_mid.png`, `…v07_settings_bottom.png` | Settings top to bottom |
| `set-d__t09_dark_settings.png` | Settings in dark mode |
| `misc-d__v08_404.png` | Unknown address, first frame (blank) |
| `misc-d__v13_saved_toast.png` | Sign-in dialog after clicking the star |
| `filt__r08_filtered_feed.png`, `filt__r11_toast.png` | Filtered feed; "Link copied" toast |
| `filt__r13_privacy_settled.png` | Privacy page |

The full set of 251 screenshots, with DOM dumps and accessibility trees, is in the temporary session scratchpad at `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/shots/` and `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/ux-raw/`; a reboot may clear it.
