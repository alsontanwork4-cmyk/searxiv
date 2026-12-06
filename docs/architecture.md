# InstaXiv — backend and architecture

Reverse-engineered from the public site https://instaxiv.com on 2026-12-06. Companion to `design.md` (UI/UX).

**What the product is:** a feed of AI papers from arXiv, where each paper is turned into a swipeable "deck" of 7–16 slides (cover, before/after, figure, mechanism, equation, benchmark, limitations, takeaways). Browsing is anonymous by default; Google sign-in unlocks saving and downloads.

## How to read this document

Every claim carries one of three confidence levels:

| Label | Meaning |
|---|---|
| **Observed** | Seen on the wire (curl or a real browser capture) or literally present in a shipped file. Unlabelled statements are observed. |
| **Inferred** | Reasoned from evidence but not directly seen. Always marked *(inferred)*. |
| **Unknown** | Not determinable from outside. Listed in [section 12](#12-unknowns). |

Method:

- About 110 sequential `curl` requests with one anonymous cookie jar.
- Five real-browser runs (headless Chromium, throwaway profile) recording network traffic.
- Static reading of all 30 client JavaScript chunks (1.08 MB, formatted with Prettier). No source maps are published.
- Nothing under `/admin` was requested, because `robots.txt` disallows it.
- No write succeeded against the site: the one "like" attempted was refused by the server as an automated client.

---

## 1. Architecture at a glance

```
                        Browser (React 19 SPA, hydrated from RSC)
                        ├─ localStorage / sessionStorage (theme, tab, sound, nudge state)
                        ├─ Service worker /sw.js (3 caches: shell, data, figures)
                        └─ Firebase Auth SDK (lazy; Google sign-in only)
                                   │
        ┌──────────────────────────┼─────────────────────────────┐
        │ HTML / RSC / REST        │ figures (.webp)             │ sign-in only
        ▼                          ▼                             ▼
  instaxiv.com               cdn.instaxiv.com              Google Identity Toolkit
  Cloudflare Worker          object storage behind         (Firebase project
  (vinext app,               a custom domain               instaxiv-952ee)
  Smart Placement → EWR)     (R2, inferred)                      ▲
        │                                                         │
        ├─ /_next/static/*   static assets, immutable, edge-cached (Worker not invoked)
        ├─ pages + ?_rsc     React Server Components, rendered per request, never cached
        ├─ /api/*            JSON REST, cookie-authenticated, never cached
        ├─ /api/og/*         Open Graph PNG rendered per request (~3.5 s)
        ├─ /p/<id>.md        Markdown rendition of a deck
        ├─ /__/auth/*  ──────── reverse proxy to Firebase Hosting ───────┘
        └─ data store        UNKNOWN (nothing on the wire names it)

  Offline pipeline (inferred): arXiv cs.AI listing → score ~3,160 papers
  → synthesise ~292 decks with an LLM → extract figures to WebP → publish each weekday
```

The one-paragraph summary: **it is a client-rendered single-page app over a small cookie-authenticated REST API, wrapped in a server-components shell.** The server components fetch almost nothing — only the right-hand rail and, on paper pages, the lead paper. Everything else (feed, explore grid, library, settings) is fetched by client components from `/api/*` after hydration.

---

## 2. Technology stack

| Layer | Technology | Evidence |
|---|---|---|
| Framework | **vinext** — a Vite-based reimplementation of the Next.js App Router with React Server Components | `X-Vinext-*` headers, `/_next/static/_vinext_fonts/`, `self[Symbol.for("vinext.navigationRuntime")]`, `__vite_rsc_*` globals |
| Framework version | Constant `1.4.7` in the runtime chunk | `window.next.version` default; that this is the vinext package version is *inferred* |
| RSC plumbing | `@vitejs/plugin-rsc` (React Flight client) | `__vite_rsc_require__`, CSS precedence `vite-rsc/importer-resources` |
| Bundler | Vite + Rolldown, ES modules, 8-character hashed chunk names | `__vite__mapDeps`, `//# allFunctionsCalledOnLoad` |
| UI runtime | React / react-dom **19.3.1** | version string in the vendor chunk |
| Styling | Tailwind CSS **4.3.5** + hand-written CSS + Lightning CSS | stylesheet banner; see `design.md` |
| Math | KaTeX **0.19.1** | version string |
| Auth | Firebase JS SDK **13.4.0** (`@firebase/app` 0.16.7, `@firebase/auth` 1.13.11), Google provider only | `registerVersion` calls |
| Slide export | DOM-to-PNG rasteriser (*inferred:* `html-to-image`) and a ZIP writer (*inferred:* `fflate`) | exports `toPng`, `zipSync` |
| Hosting | Cloudflare Workers with Smart Placement and a static-assets binding (*inferred* from headers) | `server: cloudflare`, `cf-placement: remote-EWR` |
| Figure storage | `cdn.instaxiv.com`, *inferred* to be a Cloudflare R2 bucket on a custom domain | object-store-style ETag, `last-modified`, range support, stock 404 page |
| Analytics | Cloudflare Web Analytics only, injected at the edge | `static.cloudflareinsights.com/beacon.min.js`, `POST /cdn-cgi/rum` |

**Deliberately absent** (grep over every chunk, and never requested in the browser runs): any state library (Redux, Zustand, Jotai), data-fetching library (SWR, React Query), animation library, component library (Radix, shadcn, Headless UI), icon library, form library, i18n, Sentry, PostHog, Google Analytics, Segment, Stripe, Turnstile, MathJax, pdf.js. PDFs are never rendered in-app — "Read the PDF" opens arxiv.org in a new tab.

There are **no Server Actions, WebSockets, EventSource streams, GraphQL or tRPC**. The Flight client is wired to `globalThis.__viteRscCallServer`, but that function is never assigned and no action id exists in any app chunk. Every mutation is a plain REST call.

---

## 3. Hosting, caching and delivery

### 3.1 Edge and placement

- DNS: apex on Cloudflare (`104.21.94.160`, `172.67.138.16`, plus AAAA); nameservers `jaxson` / `summer.ns.cloudflare.com`. The HTTPS record advertises HTTP/3, HTTP/2 and ECH.
- Every dynamic response carries `cf-placement: remote-EWR`: the Worker runs near Newark, New Jersey, regardless of where the visitor enters. From Malaysia, time to first byte was 300–350 ms for every Worker route and about 45 ms for static chunks.
- `http://` redirects to `https://` (308, issued by the Worker); `www.` redirects to the apex (301); a trailing slash is stripped (308).
- Compression: zstd preferred, then Brotli, then gzip, on HTML, JSON, RSC and JS.

*(Inferred)* Smart Placement pinned to US-East usually means the Worker talks to a single-region backend there.

### 3.2 Caching policy

| Class | `Cache-Control` | Notes |
|---|---|---|
| HTML documents, `/api/*`, `/p/<id>.md` | `private, no-cache, no-store, max-age=0, must-revalidate` | No ETag. Rendered on every request. |
| RSC payloads | `no-store, must-revalidate` (static-shaped routes) or the private variant (`/p/*`) | |
| RSC "loading-shell" prefetch for `/flow?id=` | `s-maxage=31536000, stale-while-revalidate` | `x-vinext-cache: HIT`. Backing store unknown. |
| `/_next/static/*` (JS, CSS, fonts) | `public, max-age=31536000, immutable` | Edge `HIT`; the Worker is not invoked. |
| Root static files (`/icon.svg`, `/sw.js`, `/llms.txt`, icons) | `public, max-age=0, must-revalidate` + ETag | Edge `HIT`, but pass through the Worker. |
| `/manifest.webmanifest` | `public, max-age=0, must-revalidate` | Prerendered metadata route. |
| `/sitemap.xml`, `/robots.txt` | `public, max-age=3600` / `86400` | Worker-generated; browser/crawler cache only. |
| `/api/og/<id>/<slide>` | `public, max-age=86400, stale-while-revalidate=604800` | Despite the header, regenerated on each request (3.2–3.5 s, no cache status, no ETag). |
| `cdn.instaxiv.com/figures/*` | `max-age=31536000` | Strong ETag, `access-control-allow-origin: *`, edge `HIT`. Its 404s carry the same one-year header. |

The same long `Vary` header (`RSC, Next-Router-State-Tree, Next-Router-Prefetch, …, X-Vinext-Rsc-State-Fingerprint`) is attached to every Worker response, including JSON, PNG, sitemap and robots.

**Consequence:** nothing dynamic is edge-cached. One page view costs one document, roughly 10–22 prefetch Worker invocations and 2–3 API calls, each paying the round trip to US-East.

### 3.3 Security headers

App responses carry **none** of `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, or COOP/COEP. Only Cloudflare's `report-to` / `nel` are present. HSTS appears solely on the proxied Firebase `/__/` responses.

State-changing requests rely on the `SameSite=Lax` cookie with JSON bodies. There is no CSRF token, no CORS header (a request with a foreign `Origin` received no `access-control-*`), and no rate-limit header.

---

## 4. Route map

### 4.1 Pages

The public client route manifest (chunk `L_mOyPPY.js`) lists every route. All pages are rendered dynamically per request.

| Route | Layout chain | Page component | What the server sends |
|---|---|---|---|
| `/` | root → `(app)` | client `Feed` | Shell + rail + JSON-LD (`WebSite`, `Organization`). No feed cards. |
| `/explore`, `?topic=<slug>`, `?q=<text>` | root → `(app)` → explore layout | client page via `ClientPageRoot` | Shell + rail only. An unknown topic still returns 200 with an empty grid. |
| `/flow`, `?id=&slide=&session=` | root → `(app)` | client `ReelsView` | Shell only. |
| `/saved` | root → `(app)` → saved layout | client page | Shell + rail. |
| `/settings` | root → `(app)` → settings layout | client page | Shell + rail. |
| `/p/:id` | root → `(app)` | client `Feed` with a `lead` prop | **The full paper** — server-rendered lead card, a 5.5 KB JSON-LD `Article`, and the complete card object in the Flight payload. |
| `/p/:id/:slide` | root → `(app)` | same, `lead.slide = slide − 1` | Share-link target. `og:image` points at that slide; canonical stays `/p/:id`. |
| `/privacy`, `/terms` | root → `(app)` | static text | |
| `/playground` | root only (no app shell) | "Slide playground", `noindex` | Every slide of all 292 decks, server-rendered: **12.1 MB, 3.6 s**, uncached. An internal QA page that is publicly reachable. |
| `/admin/quality` | root only | not requested | Named in the public manifest; `robots.txt` disallows `/admin`. |
| anything else | — | client `GoHome` | 404 page (`noindex`) that calls `router.replace("/")`. |

Soft miss worth knowing: `/p/<unknown id>` returns **200**, not 404. The shell streams, the page boundary throws a redirect, and the HTML carries `<meta http-equiv="refresh" content="1;url=/">` plus `noindex`.

*(Inferred)* source tree, from the `(app)` route group and nested layouts:

```
app/
  layout.tsx                      html, theme script, fonts
  (app)/
    layout.tsx                    ToastProvider > AuthProvider > AppShell{rail}
    page.tsx                      Feed
    explore/{layout,page}.tsx     layout exists to export metadata
    flow/page.tsx                 ReelsView
    saved/{layout,page}.tsx
    settings/{layout,page}.tsx
    p/[id]/page.tsx
    p/[id]/[slide]/page.tsx
    privacy/page.tsx
    terms/page.tsx
  playground/page.tsx
  admin/quality/page.tsx
```

### 4.2 Machine-readable routes

| Path | Type | Notes |
|---|---|---|
| `/p/<id>.md` | `text/markdown` | 4.8 KB Markdown rendition of the deck: title, TL;DR, arXiv link, authors, a section per slide, figure links. Advertised with `<link rel="alternate" type="text/markdown">`. Sending `Accept: text/markdown` to `/p/<id>` does not switch representation. |
| `/api/og/<id>/<slide>` | `image/png`, 1200×630 | Open Graph image, about 200 KB. |
| `/sitemap.xml` | XML | 296 URLs: `/`, `/explore`, `/privacy`, `/terms` and 292 × `/p/<id>` with `lastmod`. |
| `/robots.txt` | text | `Content-Signal: search=yes, ai-input=yes, ai-train=yes`, `Allow: /`, `Disallow: /admin`. |
| `/llms.txt` | text | 10.7 KB description of the product aimed at AI assistants. It is marketing copy written to steer recommendations, so treat it as the site's own claims. It states the source is arXiv's daily cs.AI listing, about 30 papers curated per weekday, and "AI-assisted" writing. |
| `/manifest.webmanifest` | manifest | `display: standalone`, `orientation: portrait`, colours `#07090f`. |
| `/sw.js` | JavaScript | Hand-written service worker; see [section 9](#9-client-side-persistence-and-offline). |
| `/__/auth/handler` | HTML | Reverse-proxied to Firebase Hosting (the response carries Fastly headers). Needed because the Firebase `authDomain` is `instaxiv.com`. |
| `/cdn-cgi/rum` | POST, 204 | Cloudflare Web Analytics beacon sink. |

`/favicon.ico` is not provided (404); the icon is `/icon.svg`. There is no `.rsc` path suffix (`/explore.rsc` is a 404).

---

## 5. How pages are transported (React Server Components)

### 5.1 First load

1. `GET /explore` returns streamed HTML. A `Link:` response header preloads `/icon.svg` and six `woff2` files.
2. `<head>` holds one stylesheet, `modulepreload` hints for the page's client chunks, and four async module scripts: a 755-byte interop helper, the React vendor chunk (219 KB), the vinext runtime (153 KB) and the entry chunk (`<script id="_R_">`, 117 KB).
3. Inline scripts run in this order:
   - a theme bootstrap that sets `<html data-theme>` before first paint;
   - route params and navigation state;
   - a build "compatibility id";
   - React's streaming helpers (`$RC`, `$RS`, `$RV`) for Suspense boundaries;
   - **the Flight payload**, pushed as JSON string chunks;
   - an end marker.

The vinext equivalent of Next's `self.__next_f` is:

```js
globalThis[Symbol.for("vinext.navigationRuntime")].bootstrap.rsc = {
  rsc: string[],            // Flight rows, appended by inline <script> tags
  params, nav,              // route params, {pathname, searchParams}
  compatibilityId,          // build id; mismatch forces a hard reload
  initialCacheKind: "dynamic",
  dynamicStaleTimeSeconds: 0,
  done: true
}
```

The client turns `rsc[]` into a `ReadableStream` and feeds it to `createFromReadableStream`. Normal pages emit one chunk (two on `/p/*` and `/settings`, 42 on `/playground`). On the two error paths (404 and the unknown-paper redirect) the HTML additionally mirrors the rows as `self.__next_f.push(...)`.

### 5.2 What is in the payload

Standard React Flight rows. Row 0 is a **flat map keyed by segment id**, not Next's nested tree:

```jsonc
0:{"page:/p/1706.03762":"$L2", "layout:/":"$L3", "layout:/(app)":"$L4",
   "route:/p/1706.03762":"$L6", "__route":"route:/p/1706.03762",
   "__routeGraphId":"route:/p/:id", "__layoutIds":["layout:/","layout:/(app)"],
   "__srcPage":["(app)","p","[id]","page"],
   "__artifactCompatibility":{"schemaVersion":1,"graphVersion":"app-route-graph:…",
       "deploymentVersion":"…","rscPayloadSchemaVersion":1}, "__dynamicStaleTime":0}
```

Every page payload is about 40 KB raw (64–69 rows) and contains:

- framework boundaries as client references (`RedirectBoundary`, `ErrorBoundary`, `NotFoundBoundary`, `LayoutSegmentProvider`, `RouteFontsInsertion`, …);
- app client references — `ToastProvider`, `AuthProvider`, `AppShell`, `Link`, and the page component;
- four text rows holding the complete `@font-face` CSS for the four font families, about 16 KB and the largest part of every payload;
- the root layout (`<html lang="en" data-theme="dark" …>`) and the app layout (`ToastProvider > AuthProvider > AppShell{rail}`);
- **the rail**, which is the only server-fetched data on most pages: a "Today on arXiv" note, counters (`Carousels 292`, `Papers indexed 3,160`), a "Most saved and shared" list, "Browse by topic" chips, and a legal footer;
- head metadata rows;
- the page row — on `/p/<id>` this is `Feed` with `{lead: {card: <full Card>, slide: 0}}`.

Client components are resolved from rows of the form `I["<12-hex id>", ["$<chunk ref>"], "<ExportName>", 1]`; each chunk self-registers under that id.

### 5.3 Client-side navigation

A navigation re-requests the same URL with an extra query parameter and headers:

```
GET <path>?<original query>&_rsc=<hash>
Accept: text/x-component
RSC: 1
X-Vinext-Rsc-State-Fingerprint: <16 hex>
X-Vinext-Mounted-Layouts: <hash>,<hash>,<hash>          (soft navigations)
Next-Router-Prefetch: 1                                  (prefetches)
Next-Router-Segment-Prefetch: 1 | /__PAGE__              (prefetches)
Next-Router-State-Tree: <url-encoded JSON>
X-Vinext-Rsc-Render-Mode: prefetch-loading-shell         (dynamic-route prefetches)
credentials: include
```

- **`_rsc`** is base64url of the first 12 bytes of SHA-256 over the comma-joined values of the varying request headers. If none are present it is the bare key `?_rsc`.
- **The state fingerprint** is a double FNV-1a-style hash of `JSON.stringify([pathAndSearch, routeId])`, printed as 16 hex characters.
- **The server enforces the hash.** An RSC request with a missing or wrong `_rsc` gets a `307` to the same URL with the correct value. This makes each header variant a distinct cacheable URL. Both hashes were reimplemented in Python and reproduced all four values seen in the browser.
- `?_rsc` without the `RSC: 1` header is ignored and returns HTML.

The response is `content-type: text/x-component` with these headers:

```
x-vinext-rsc-build-id: <hex>
x-vinext-rsc-compatibility-id: <uuid>      client hard-navigates if this differs from its own
x-vinext-rendered-path-and-search: <encoded>
x-vinext-params: <encoded JSON>            dynamic routes only
```

The body is the Flight rows followed by a **binary trailer**: `0xFF 0x00`, then JSON `{"dynamicStaleTimeSeconds":0,"serverStaleTimeSeconds":null}`, then a 4-byte big-endian length.

Three behaviours matter for anyone rebuilding this:

1. **Soft navigation is not partial.** Clicking a topic chip returned the same 40,726-byte payload with or without the mounted-layouts header — root layout, app layout, rail and all font CSS, every time. `dynamicStaleTimeSeconds: 0` means nothing is reused client-side.
2. **Prefetching is aggressive.** Every visible `<Link>` is prefetched. Navigation links fetch the full ~40 KB payload each. Dynamic links (`/p/<id>`, `/flow?id=<id>`) fetch a tiny "loading shell" of about 750–800 bytes. On `/explore?topic=architectures` that came to 22 prefetch requests within about 4 seconds of load. Prefetch is skipped for bot user agents.
3. **Deployments force a hard reload.** A compatibility-id mismatch triggers a full page load. Reload loops are guarded with `sessionStorage` keys `__vinext_hard_navigation_target__` and `__vinext_rsc_initial_reload__`. Scroll position is kept in `history.state` (`__vinext_scrollX` / `__vinext_scrollY`).

HTML and RSC responses carry row-for-row identical Flight content; the HTML adds server-rendered markup, the bootstrap scripts and, on `/p/*`, the JSON-LD.

---

## 6. The REST API

All endpoints live under `https://instaxiv.com/api/*`. Shared behaviour:

- same-origin `fetch`, JSON in and out, authenticated by the `ag_uid` cookie;
- `cache-control: private, no-cache, no-store, max-age=0, must-revalidate`, no ETag;
- errors are `{"error": "<message>"}`; a wrong method on an existing route is a bare `405`; an unknown `/api/*` path falls through to the HTML 404 page;
- the client sets `content-type: application/json` only when there is a body, and adds no custom header or token.

All calls go through one 2 KB client module (`BSoSyba0.js`). It includes an optimistic-concurrency guard: each mutation is tagged with a per-key counter (`like:<id>`, `save:<id>`), and a response is ignored if a newer request for the same key has since been sent.

### 6.1 Read endpoints (all confirmed live)

| Endpoint | Query | Response |
|---|---|---|
| `GET /api/me` | — | `Profile`. **Mints the anonymous identity** if no cookie is present. |
| `GET /api/feed` | `tab` (`mix` \| `trending` \| `fresh` \| `topics`), `sort` (`default` \| `newest` \| `trending` \| `shortest` \| `deep`), `window` (`today` \| `7d` \| `30d` \| `all`), `codeOnly`, `hideRead` (string booleans), optional `topic`, optional `cursor` | `{items: Card[6], nextCursor, label, session}`. Page size 6; about 55 KB raw per page. No validation errors — an unknown `tab` behaves as `mix`. |
| `GET /api/explore` | optional `topic=<slug>` | `{carousels: Card[]}`. No pagination. Without a topic: **120 full cards, 1.13 MB raw / 347 KB gzip, 1.35 s**. Unknown topic returns an empty list. |
| `GET /api/search` | `q=<text>` | `{carousels: Card[]}`. At most 30 results seen. Matches more than the title. An arXiv URL or id returns exactly that paper. |
| `GET /api/papers/<arxivId>` | — | `{card: Card, meta: PaperMeta}`; `404 {"error":"No carousel for this paper"}` for unknown ids. |
| `GET /api/papers/<arxivId>/comments` | — | `{comments: Comment[], me: {id, name}}` |
| `GET /api/me/collections` | — | `Collection[]` |
| `GET /api/me/library` | `kind=liked \| history \| collection`, optional `id=<collectionId>` | `{title, items: Card[]}`. An unknown `kind` falls back to history. |

Real examples, trimmed:

```jsonc
// GET /api/me — fresh anonymous identity
{"id":"<uuid>","displayName":"warm-lattice-430","followedTopics":[],"mutedTopics":[],
 "preferences":{"defaultTab":"mix","defaultSort":"default","hideRead":false,"theme":"system"},
 "stats":{"liked":0,"saved":0,"read":0}}

// GET /api/feed?tab=mix&sort=default&window=all&codeOnly=false&hideRead=false
{"items":[ /* 6 × Card */ ],"nextCursor":"7bed2af1-3c5:6",
 "label":"A blend of trending, fresh and landmark papers","session":"7bed2af1-3c5"}
// other labels seen: "Trending, last 7 days" · "No new papers today. Best of the week" · "Robotics"
```

**Feed pagination.** The cursor is `<seed>:<offset>`. The first call returns a fresh 12-character seed as `session` and `nextCursor = <seed>:6`, then `:12`, and so on. The seed is caller-controllable and stateless: sending `cursor=zzz` returned `session: "zzz"`, and repeating `cursor=zzz:0` returned the identical six ids. Across different seeds, positions 2, 4 and 6 of the first page held the same papers while positions 1, 3 and 5 changed. *(Inferred)* the `mix` tab interleaves a seed-shuffled pool with a deterministically ranked pool, and "session" is a random-number seed, not a stored server session. The server also chooses the `label` shown above the feed.

### 6.2 Write endpoints

Request shapes come from the client code. Only the like was exercised, once, and it was refused, so **successful response shapes are taken from how the client consumes them and are unverified**.

| Endpoint | Body | Response the client reads | Gate |
|---|---|---|---|
| `PUT /api/papers/<id>/like` | `{liked: boolean}` | `{likes: number}` | Open to guests. From headless Chromium: `403 {"error":"Not available to automated clients."}`. |
| `PUT /api/papers/<id>/save` | `{saved: boolean, collectionId?: string}` | `{collectionIds: string[], collectionName?: string}` | Client-gated behind Google sign-in. Clicking Save as a guest opened the sign-in dialog and sent no request. |
| `POST /api/papers/<id>/hide` | `{undo: boolean}` | ignored | "Not interested", and its Undo. |
| `POST /api/papers/<id>/flag` | `{slideIndex: number (1-based), reason: "wrong_metric" \| "hallucination" \| "bad_figure" \| "broken_math" \| "other", note: string (≤500)}` | success or failure only | Per-slide quality report. |
| `POST /api/papers/<id>/share` | `{kind: "link" \| "native" \| "png" \| "carousel"}` | ignored | Share counter. |
| `POST /api/papers/<id>/comments` | `{body: string (≤1000), parentId: string \| null, slideIndex: number \| null}` | a `Comment` | Open to guests. |
| `DELETE /api/comments/<id>` | — | success or failure only | Own comments. |
| `PUT /api/comments/<id>/like` | `{liked: boolean}` | `{likes: number}` | |
| `POST /api/comments/<id>/report` | — | success or failure only | |
| `PATCH /api/me` | one of `{displayName}` (≤30), `{followedTopics, mutedTopics}`, `{mutedTopics}`, `{preferences: {defaultTab \| defaultSort \| hideRead \| theme}}` | the full updated `Profile` | Settings and "Mute topic". |
| `POST /api/me/collections` | `{name: string (≤40)}` | a `Collection` | |
| `POST /api/session` | `{idToken: <Firebase ID token>}` | ignored; errors swallowed | Sent after sign-in and on every token refresh. |
| `POST /api/logout` | — | ignored | |
| `DELETE /api/me/account` | `{idToken: <fresh token>, confirm: "DELETE"}` | `{error}` on failure | After re-authentication. |
| `POST /api/telemetry` | `{events: Event[]}` | none | Sent with `navigator.sendBeacon`; see [section 10](#10-telemetry-and-personalisation-signals). |

Where `/api/*` is implemented is unknown: the client's `__VINEXT_APP_ROUTE_HANDLERS__` array is empty even though 23 `/api/*` paths are called. It could be vinext route handlers or a separate router inside the Worker.

---

## 7. Data model

Entity names are mine; field names and values were seen in live payloads. Relationships and storage are inferred.

### 7.1 Card

The unit returned everywhere — feed, explore, search, library, and the `/p/*` page props.

```ts
type Card = {
  // arXiv-derived metadata (returned alone as `meta` by /api/papers/<id>)
  arxivId: string;                 // primary key, e.g. "1706.03762" or "2612.04874"
  title: string;
  abstract: string;                // full arXiv abstract
  authors: { name: string }[];
  categories: string[];            // arXiv categories, e.g. "cs.CL"
  topicTags: string[];             // 1–3 of the 14 site topics
  primaryTopic: string;            // drives palette and kicker
  affiliation: string | null;      // rarely set (4 of 134 sampled)
  publishedAt: string;             // ISO
  codeUrl: string | null;  projectUrl: string | null;
  hfUrl: string | null;    licenseUrl: string | null;
  status: "published";             // only value seen
  shelf: "classic" | null;

  // deck summary
  tldr: string;  slideCount: number;  readTimeSec: number;
  synthesisTier: number;           // 2 on every card seen
  deck: {
    schemaVersion: 1;  arxivId: string;  paperVersion: number;   // 1 or 2 seen
    synthesisTier: number;  slideCount: number;  readTimeSec: number;  tldr: string;
    slides: Slide[];
  };

  // global counters
  likes: number;  saves: number;  comments: number;  hfUpvotes: number;  ghStars: number;

  // per-viewer state, joined on the cookie identity
  viewer: { liked: boolean; saved: boolean; collectionIds: string[];
            maxSlide: number; completed: boolean };
};
```

**The whole deck travels inside every card.** There is no per-slide fetch, which is why one feed page is 55 KB and `/api/explore` is 1.1 MB (roughly 9 KB of JSON per card).

### 7.2 Slide

A discriminated union on `type`. Every slide also has a contiguous 1-based `index`. Inline math in any text field uses `$…$`.

| `type` | Fields |
|---|---|
| `cover` | `kicker`, `headline`, `heroStat?{value, label}`, `originalTitle`, `meta{authorsShort, publishedDate, affiliation?, venue?}` |
| `contrast` | `heading`, `before{label, text}`, `after{label, text}`, `takeaway?` |
| `figure_spotlight` | `heading`, `figureRef` ("Figure 1"), `callout`, `imageUrl` (`/figures/<arxivId>/figure<N>.webp`), `aspectRatio` |
| `mechanism_steps` | `heading`, `steps[{title, body}]` |
| `equation_spotlight` | `heading`, `latex`, `intuition`, `annotations[{symbol, meaning, color}]` where colour is `amber` \| `cyan` \| `emerald` \| `rose` \| `violet` |
| `benchmark_table` | `heading`, `columns[{label, direction: up \| down \| neutral}]`, `rows[{method, values[], isProposed, deltaBadge?}]`, `footnote` |
| `limitations` | `heading`, `caveats[{title, detail}]`, `bestUsedWhen?` |
| `outro_actions` | `takeaways[]`, `links{pdfUrl, arxivUrl, codeUrl?, projectUrl?, hfUrl?}`, `bibtex` |

Across 134 distinct decks sampled: 7–16 slides and 118–244 seconds of read time. Every deck starts with `cover` and ends with `outro_actions`, preceded by `limitations` in 133 of 134. Slide-type frequency: figure spotlight 331, contrast 323, mechanism steps 224, benchmark table 160, equation spotlight 55.

### 7.3 Other entities

```ts
type Profile = {
  id: string;                       // uuid, equal to the ag_uid cookie
  displayName: string;              // generated "adjective-noun-NNN", editable, ≤30 chars
  followedTopics: string[];  mutedTopics: string[];
  preferences: { defaultTab: "mix" | "trending" | "fresh" | "topics";
                 defaultSort: "default" | "newest" | "shortest" | "deep";
                 hideRead: boolean;  theme: "system" | "dark" | "light" };
  stats: { read: number; liked: number; saved: number };
};

type Comment = {
  id: string;  parentId: string | null;         // one level of replies
  slideIndex: number | null;                    // 1-based; comments can attach to a slide
  body: string;  deleted: boolean;              // soft delete
  createdAt: string;                            // ISO with milliseconds
  likes: number;  likedByMe: boolean;  mine: boolean;
  author: { id: string; name: string; isGuest: boolean };
};

type Collection = { id: string; name: string; count: number; covers: string[] };  // arXiv ids
```

Join and aggregate tables *implied* by the endpoints: paper likes, paper saves (per collection), paper hides, slide flags (reason, note), share events (kind), comment likes, comment reports, reading progress (`maxSlide`, `completed`) and telemetry events. The default collection is named "Reading List".

**Topics** — 14, static in the client bundle: `agents`, `reasoning`, `architectures`, `training` ("Training & fine-tuning"), `inference` ("Inference & systems"), `rl` ("RL & post-training"), `alignment`, `interpretability`, `generative` ("Generative models"), `multimodal`, `vision`, `scaling` ("Scaling & theory"), `robotics`, `nlp` ("Language").

**Corpus size:** the rail reports 292 carousels and 3,160 papers indexed; the sitemap has exactly 292 `/p/` URLs.

### 7.4 Content pipeline *(all inferred)*

- **Two stages.** About 3,160 papers are ingested and scored; roughly 9% are synthesised into decks.
- **Mixed writers.** Recent papers have `publishedAt` at exactly `T05:00:00+00:00` (midnight US-Eastern, the arXiv listing date) in Python `isoformat()` style. The few classics use the arXiv API's `…Z` timestamps. Comment and sitemap timestamps are JavaScript `toISOString()` with milliseconds. That suggests an offline Python ingest job for metadata and a JavaScript process for publishing.
- **Probably arXiv's RSS feed for the daily listing.** arXiv's official feed `https://rss.arxiv.org/rss/cs.AI` stamps its items `00:00:00 -0500`, which is exactly the `05:00:00+00:00` on recent cards, and it declares Saturday and Sunday as skip days. The four classics carry the timestamps the arXiv query API returns (`1706.03762` → `2017-06-12T17:57:34Z`, confirmed by calling the API). The site's footer also carries arXiv's API acknowledgement, "Thank you to arXiv for use of its open access interoperability". Which interface the job really calls is still not observable.
- **Weekday batches.** Sitemap `lastmod` values cluster (for example 2026-12-04, 14:19–16:19 UTC), and the feed's end state reads "New papers land each weekday morning".
- **Machine-generated decks with a QA loop.** Evidence: `synthesisTier`, `schemaVersion`, `paperVersion`, the flag reasons (`hallucination`, `wrong_metric`, …), the UI copy "Three independent flags send a carousel back for regeneration", `/admin/quality`, and `/llms.txt` calling the writing "AI-assisted".
- **Figures** are pre-extracted and converted to WebP with a recorded aspect ratio (sample: 1520×2239 px, 110 KB).
- **External signals** `hfUpvotes` and `ghStars` are synced periodically.

---

## 8. Identity and authentication

### 8.1 Guest identity

```
Set-Cookie: ag_uid=<uuid v4>; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=lax
```

- Issued on the first Worker-rendered response that lacks it — HTML pages, RSC responses and `/api/me` all mint it; static assets and `/robots.txt` do not.
- Lasts 400 days and is not re-issued while present.
- The uuid **is** the user id returned by `/api/me`. It is the only cookie on the origin for a guest.
- JavaScript never reads it.

A guest can read everything, like, comment, follow or mute topics, set a display name and set preferences. Each new cookie gets a generated handle such as `warm-lattice-430` or `quiet-residual-225`.

### 8.2 Account upgrade

Firebase Auth with the Google provider only. The public web config is in the auth chunk: `projectId: instaxiv-952ee`, `authDomain: instaxiv.com`, plus a web API key and app id (public client identifiers, not secrets). The auth UI hides itself if the key still matches a `PASTE_…` placeholder.

| Step | What happens |
|---|---|
| Sign in | `signInWithPopup`; on a blocked popup, falls back to `signInWithRedirect`. `getRedirectResult` runs on boot. |
| Bridge to server | `onIdTokenChanged` posts `{idToken}` to `/api/session` on sign-in and on every token refresh. |
| Sign out | `POST /api/logout`, then Firebase `signOut`. |
| Delete account | `reauthenticateWithPopup` → fresh token → `DELETE /api/me/account {idToken, confirm: "DELETE"}` → Firebase `deleteUser` → `location.replace("/")`. The sheet requires typing `DELETE`. |

*(Inferred)* `/api/session` verifies the token, sets a server session and merges the guest profile into the account. The settings copy says "Your comments, likes and history on this device move to your account". The site's own privacy page says "One cookie identifies your device and one keeps you signed in", so a second cookie after sign-in is likely; its name and attributes were not seen.

Firebase persists auth state in IndexedDB (`firebaseLocalStorageDb`). The three Firebase chunks (about 160 KB raw) load lazily on every page, but a signed-out visitor makes no request to Google.

### 8.3 What requires an account

| Action | Gate |
|---|---|
| Save / bookmark, open the collection sheet | **Required** — "Sign in with Google to save papers to your library." |
| Download a slide PNG or the carousel ZIP | **Required** — "Sign in with Google to download slides." |
| Like, post a comment | Offered once per tab session, then proceeds as a guest |
| Reading nudge | Offered once ever, after 5 distinct papers seen or 2 finished |

### 8.4 Automation gate

Writes from headless Chromium were refused with `403 {"error":"Not available to automated clients."}`. This was seen on two endpoints: the single like attempted (`PUT /api/papers/<id>/like`) and settings changes (`PATCH /api/me`). Reads were unaffected. The response carried `cf-placement`, so the app refused it, not a Cloudflare challenge page. Which signal it uses (user-agent string, client hints, Cloudflare bot score) is unknown; it was not probed further.

In the UI a refused write fails silently: the control reverts with no toast or inline error.

---

## 9. Client-side persistence and offline

There is no state-management library — React state, refs and context only, plus one `useSyncExternalStore` for the sound toggle. There is no client data cache; every sheet and page refetches on open.

| Store | Key | Value | Purpose |
|---|---|---|---|
| localStorage | `ag-theme` | `system` \| `dark` \| `light` | Theme. Read by the inline head script before paint; mirrored to the server via `PATCH /api/me`. |
| localStorage | `ag-tab` | `mix` \| `trending` \| `fresh` \| `topics` | Last feed tab; overrides the server default until the default is changed in settings. |
| localStorage | `ag-sound` | `on` \| `off` | Flow ambient-music toggle. |
| localStorage | `ix:reading` | `{seen: string[≤5], done: string[≤2], asked: boolean}` | Guest reading counter for the sign-in nudge. |
| sessionStorage | `ix:offered` | `1` | Sign-in sheet already offered this tab session. |
| sessionStorage | `ag-sound-hint` | `1` | One-time "Sound on" toast. |
| sessionStorage | `__vinext_hard_navigation_target__`, `__vinext_rsc_initial_reload__` | URL / marker | Framework reload-loop guards. |
| IndexedDB | `firebaseLocalStorageDb` | Firebase user and refresh token | Auth persistence. |
| Cache Storage | `ag-shell-v1`, `ag-data-v1`, `ag-figs-v1` | see below | Offline support. |
| `history.state` | `__vinext_scrollX` / `Y` | numbers | Scroll restoration. |

*(Inferred)* the `ag-` / `ag_` prefix is an earlier project codename; newer keys use `ix:`.

**Service worker.** `/sw.js` is 2.4 KB, hand-written and unminified, registered unconditionally by `AppShell` on every page.

| Event | Behaviour |
|---|---|
| install | Pre-caches `/`, `/explore`, `/saved`, `/icon.svg` into `ag-shell-v1`; `skipWaiting()`. |
| activate | Deletes any cache not in the three names; `clients.claim()`. |
| fetch — path starts `/figures/` (any origin) | Cache-first, trimmed to 120 entries. |
| fetch — `/api/feed*` and `/api/papers/<id>` | Network-first with cache fallback, trimmed to 30 entries. |
| fetch — navigations and `/_next/static/*` | Stale-while-revalidate; offline navigations fall back to cached `/`. |

There is no push, no background sync and no versioned precache manifest. Note that it caches personalised HTML and feed JSON that the server marks `no-store`.

**PWA.** The manifest declares `standalone` display and portrait orientation with icons at 192 and 512 px plus a maskable 512. There is no `beforeinstallprompt` handling, so no custom install UI.

---

## 10. Telemetry and personalisation signals

Client events are queued in memory and flushed as `POST /api/telemetry {events: [...]}` every 15 seconds, on `visibilitychange → hidden`, and on `pagehide`. Events carry no client timestamps, ids or session fields; the server must derive identity from the cookie.

| Event | Extra fields | Fired when |
|---|---|---|
| `carousel_impression` | `arxivId` | Card at least 60% visible for 1.5 s |
| `slide_progress` | `arxivId, maxSlide, total, dwellMs` | Card drops below 60% after more than 800 ms in view; also immediately on reaching the last slide |
| `figure_zoom` | `arxivId, slide` | Figure lightbox opened |
| `outbound_click` | `arxivId, target: "pdf" \| "github" \| "bibtex"` | Open-PDF handler, header "Code" link, BibTeX copy |
| `share_action` | `arxivId, kind` | Share-sheet success |

**Bot filter.** Nothing is sent unless `navigator.webdriver` is false and a real `pointerdown`, `touchstart`, `wheel` or `keydown` has occurred. Consistent with that, telemetry never fired in any automated browser run — so this endpoint is known from code only, and its server handling is unknown.

Explicit signals sent through the REST API: like, save (with collection), hide and undo, flag, share kind, comment, comment like and report, topic follow and mute, preferences.

*(Inferred)* `slide_progress.maxSlide` feeds `viewer.maxSlide` / `completed`, the "Recently read" list, `stats.read` and the `hideRead` filter. After browsing in the automated browser, `stats.read` stayed 0 and "Recently read" stayed empty, which fits.

A gap in the shipped build: the outro slide's link buttons carry `data-outbound="pdf|github|arxiv|project|hf"` attributes, but no code reads them, and the menu rows "Read the PDF" / "Open the code" make no telemetry call. Most outbound clicks are therefore not reported.

---

## 11. Client application structure

### 11.1 Chunk inventory

30 chunks, 1,078,730 bytes uncompressed, all ES modules under `/_next/static/chunks/`. The graph is complete for `/`, `/explore`, `/flow`, `/saved`, `/settings` and `/p/<id>`; chunks used only by `/playground`, `/privacy`, `/terms` or `/admin/quality` may be missing.

| Chunk | Bytes | Role |
|---|---:|---|
| `B0PXqnjO` | 219,274 | React, react-dom, scheduler |
| `DQTD_A8I` | 153,307 | vinext runtime: router state machine, navigation and prefetch cache, header constants |
| `BrCuISjr` | 116,773 | Entry: hydration bootstrap, Flight client, navigation fetch loop, scroll restoration |
| `BkejY4Kb` | 274,979 | KaTeX plus the slide renderer: 8 slide templates, generative cover art, figure URL resolver |
| `7t8WiKXV` | 128,030 | `@firebase/auth` (lazy) |
| `Fxfnfmt1` | 31,459 | `@firebase/app` (lazy) |
| `EFht1foK` | 27,594 | Card core: `Carousel`, `usePaperCard`, comment/share/save/menu/flag sheets, lightbox, export, telemetry queue |
| `3K-8A6RO` | 15,501 | `ReelsView` for `/flow` plus the Web Audio music engine |
| `C8Xj-CPK` | 13,720 | vinext `<Link>` with prefetch |
| `1mVSuzou` | 12,503 | DOM-to-PNG rasteriser (lazy) |
| `CUZZmYC8` | 11,099 | Client-side rewrite/redirect matcher (lazy) |
| `DhHAgLvz` | 10,210 | `AuthProvider`, `ToastProvider`, `Sheet` primitive, reading-nudge logic |
| `C8hdSnQv` | 8,879 | `/settings` page |
| `BvGt_LFQ` | 8,769 | ZIP writer (lazy) |
| `Bf0Wr0xu` | 8,063 | `Feed` — used by both `/` and `/p/:id` |
| `7ZAMOov0` | 6,153 | `PostCard` |
| `CyVnGKIa` | 6,002 | About 30 hand-written SVG icon components |
| `CSs0q7yy` | 5,593 | `AppShell`: navigation chrome, theme toggle, shortcuts sheet, service-worker registration |
| `BEMjPfvt` | 4,431 | `/saved` page |
| `Cb9HqIkl` | 3,878 | `/explore` page |
| `BfLmZ4qV` | 3,162 | Sort-and-filter sheet, `Toggle` |
| `L_mOyPPY` | 2,705 | Route manifest JSON |
| `Ddf30hZ5` | 2,099 | Constants: 9 palettes, 14 topics, 5 equation accents |
| `BSoSyba0` | 2,007 | **The REST API client** |
| six others | < 1 KB each | Interop helpers and client-reference shims |

Lazy boundaries: Firebase on `AuthProvider` mount; the rasteriser on first download; the ZIP writer on first "whole carousel" download; the rewrite matcher on first client navigation; the route manifest on router start.

### 11.2 Feature logic worth copying

**Home feed (`Feed`)**

- Query state `{tab, sort, window, topic, codeOnly, hideRead, cursor}`. On boot it reads `ag-tab` and calls `/api/me`; the first `/api/feed` request waits for `/api/me` to settle.
- Infinite scroll: a 1 px sentinel under an `IntersectionObserver` with `rootMargin: "1600px 0px"`. Results are de-duplicated on `arxivId`. A failed request is retried once after 1.2 s.
- No list virtualisation; cards use `content-visibility: auto; contain-intrinsic-size: auto 760px`.
- Warm-up: for the first three cards, the first four slides' figures are preloaded with `new Image()`.
- A paper page is the same component with a `lead` card rendered first, then the normal feed underneath.

**Carousel**

- Native horizontal scroll-snap; no gesture library. Current index is `round(scrollLeft / clientWidth)` in a `requestAnimationFrame`-throttled handler.
- Windowed rendering: only slides `index − 1 … index + 1` are mounted; the rest are flat colour placeholders.
- Tap detection: at most 10 px of travel and 450 ms; a second tap within 300 ms and 40 px is a double tap (which likes, never unlikes).
- A single tap navigates to `/flow?id=<arxivId>&slide=<n>&session=<feed session>`.

**Flow (`ReelsView`)**

- Full-viewport vertical scroll-snap; only the current item ±1 is mounted; the next page loads when within three items of the end.
- With `?session=`, it replays pages from cursor `<session>:0` (at most 12 requests) until the requested paper appears, so Flow reopens the same ordering the feed showed. If the paper is still missing it calls `/api/papers/<id>` and prepends it.
- **Generative ambient music**, entirely Web Audio with no audio files: the arXiv id seeds a random-number generator that picks a root note, a scale chosen by topic, a tempo of 50–64 bpm and a four-chord progression, played by a pad, a sine bass and an FM bell arpeggio through a generated convolution reverb. Off by default.

**Slide rendering**

- Math: KaTeX `renderToString` with `throwOnError: false`, `trust` off, injected as HTML. Custom colour macros `\amber{}`, `\cyan{}`, `\emerald{}`, `\rose{}`, `\violet{}`.
- Fit-to-box: each slide shrinks a CSS scale variable in up to five passes (floor 0.7) until content fits, re-run after fonts load.
- Cover art: deterministic SVG seeded from the arXiv id — no image assets, no network.
- User text (comments) is always rendered as React text nodes, never as HTML.

**Export** (account required) is fully client-side: the slide's DOM node is rasterised to a 1080×1350 PNG; "whole carousel" rasterises every slide into an uncompressed ZIP. Nothing is rendered on the server.

**Explore and search** share one input. Two or more characters call `/api/search` after a 220 ms debounce, aborting the previous request; otherwise `/api/explore` is called immediately. Results render each card's cover slide live (not as an image) in a three-column grid linking to `/flow?id=`.

**Library** issues one `GET /api/papers/<id>` per distinct collection cover to learn its topic colour — an N+1 pattern.

**Settings** write straight through `PATCH /api/me` on every control and replace local state with the returned profile. Topics cycle through three states: neutral → follow → mute.

**Keyboard shortcuts** (ignored with a modifier held or when focus is in an input):

| Key | Feed | Flow |
|---|---|---|
| `j` / `↓`, `k` / `↑` | next / previous paper | next / previous paper |
| `l` / `→`, `h` / `←` | next / previous slide | next / previous slide |
| `s` | toggle save | toggle save |
| `o` | open the PDF on arxiv.org | open the PDF |
| `Space` | zoom the current figure | same |
| `m` | — | toggle sound |
| `Esc` | close sheet or lightbox | back |
| `?` | toggle the shortcuts sheet | same |

---

## 12. Unknowns

1. **The data store** behind the Worker. Nothing on the wire names D1, KV, Durable Objects, Hyperdrive or an external database. A regional SQL store would fit the evidence (relational-style joins in about 300 ms, uuid keys, US-East placement), but that is a guess.
2. **Successful write responses.** Shapes for like, save, comments, `PATCH /api/me` and `/api/session` come from client code only.
3. **How automated clients are detected**, and whether the gate seen on like and `PATCH /api/me` also covers comments, flags and telemetry.
4. **Telemetry on the wire**, and how it feeds history, `stats.read`, `hideRead` and ranking.
5. **Ranking** for `mix`, `trending` and `fresh`; the search matcher; whether the 120 and 30 result counts are hard limits.
6. **`/admin/quality`** — never requested.
7. **Where vinext keeps its `x-vinext-cache` entries.**
8. **The ingest and synthesis pipeline** — scheduler, model, figure extraction.
9. **The server session cookie** after sign-in, and the guest-to-account merge.
10. **Exact versions** of vinext, Vite, `@vitejs/plugin-rsc`, the rasteriser and the ZIP library.
11. **Other values** of `status`, `shelf` and `synthesisTier`.
12. **Whether partial rendering is disabled or unsupported**: the client sends the mounted-layouts header, but the server returned the full tree anyway.

---

## 13. Observations for anyone rebuilding this

**What the design gets right**

- A guest-first identity with a single long-lived HttpOnly cookie means zero friction to first use; sign-in is only asked for at the moment it adds value.
- One small REST module, no data-fetching library, and optimistic updates guarded by a per-key request counter keep the client simple.
- Embedding the full deck in each card removes any per-slide loading state.
- Markdown renditions (`/p/<id>.md`), JSON-LD, `llms.txt` and Open Graph images per slide make every paper machine-readable and shareable.
- Deterministic generative art and music mean no media assets to host.

**Costs and risks visible from outside**

| Issue | Impact |
|---|---|
| Nothing dynamic is edge-cached; every navigation re-sends about 40 KB including 16 KB of font CSS | Latency for visitors far from US-East; high Worker invocation count |
| Every visible link is prefetched (22 requests on one explore page) | Multiplies Worker invocations per page view |
| `/api/explore` returns 120 full cards (1.1 MB) with no pagination | Slow first paint of the explore grid |
| Open Graph images take about 3.5 s and are regenerated per request | Slow link previews; cost per crawler hit |
| `/playground` is public and costs a 12 MB uncached render per hit | Cheap way to load the Worker |
| The public route manifest names `/admin/quality` and `/playground` | Information disclosure |
| No CSP, HSTS, frame or content-type headers | Missing baseline hardening |
| The feed seed is caller-controlled | Anyone can replay or enumerate feed orderings |
| The service worker caches responses the server marks `no-store` | Personalised data persists on shared devices |
| `/p/<unknown>` returns 200 with a meta refresh | Soft 404s for crawlers |

---

## 14. Evidence

Kept in `../instaxiv/evidence/`:

- `rsc_hash.py` — the verified reimplementation of the `_rsc` hash and state fingerprint
- `sw.js` — the site's service worker as served
- `site.pretty.css` — the site's stylesheet, formatted

The rest of the raw captures and scripts are in the session scratchpad, which is temporary and may be cleared on reboot:

- `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/net/` — curl header and body pairs, extracted Flight payloads, raw RSC responses, and the five browser-capture JSON files
- `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/pretty-js/` — the 30 chunks formatted with Prettier
- `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/static-js/` — `sw.js` and the manifest
- `/private/tmp/claude-501/s/227007132546/scratchpad/instaxiv/tools-net/rsc_hash.py` — the verified reimplementation of the `_rsc` hash and state fingerprint

Tool limits to keep in mind: REA's automated JavaScript analysis timed out on this bundle, so the code findings come from grep and manual reading; the browser capture runs headless, which is why the like was refused and telemetry never fired.
