import { Hono } from "hono";
import { html } from "hono/html";
import { sha256 } from "hono/utils/crypto";
import { coverFigureCredit } from "./cover.js";
import { slideLines } from "./deck-text.js";
import { embedFigure } from "./figures.js";
import { portraitSlide } from "./portrait-slide.js";
import { protectGuestWrite } from "./protection.js";
import { imageFigure, renderSlideImage, textBox } from "./slide-image.js";

/** @typedef {import("./deck.js").Slide} Slide */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {import("@cloudflare/workers-types").R2Bucket} R2Bucket */
/** @typedef {import("@cloudflare/workers-types").DurableObjectNamespace} DurableObjectNamespace */
/** @typedef {import("@cloudflare/workers-types").Fetcher} Assets */
/** @typedef {{ Bindings: { DB: D1Database, ASSETS: Assets, PREVIEW_IMAGES: R2Bucket, PREVIEW_RENDERER: DurableObjectNamespace } }} SharingEnv */

/** @type {Hono<SharingEnv>} */
export const previewRoutes = new Hono();

/** @type {Hono<import("./identity.js").GuestEnv>} */
export const sharingRoutes = new Hono();

sharingRoutes.post("/:arxivId/share", protectGuestWrite("shares", 20), async (c) => {
  const count = await c.env.DB.prepare(`
    INSERT INTO paper_shares (arxiv_id, share_count)
    SELECT arxiv_id, 1 FROM published_decks WHERE arxiv_id = ?
    ON CONFLICT (arxiv_id) DO UPDATE SET share_count = paper_shares.share_count + 1
    RETURNING share_count
  `).bind(c.req.param("arxivId")).first("share_count");
  if (count === null) return c.json({ error: "Published paper not found." }, 404);
  return c.json({ count });
});

const rendererVersion = 2;

/** @param {string} content */
async function previewRevision(content) {
  const revision = await sha256(`${rendererVersion}:${content}`);
  if (!revision) throw new Error("Preview revision requires SHA-256.");
  return revision;
}

/** @param {string} pageUrl @param {Pick<import("./deck.js").StoredDeck, "arxivId" | "content">} paper @param {Slide} slide */
export async function previewMetadata(pageUrl, paper, slide) {
  const image = new globalThis.URL(previewPath(paper.arxivId, slide.number), pageUrl);
  image.searchParams.set("v", await previewRevision(paper.content));
  const url = new globalThis.URL(pageUrl);
  url.search = "";
  const [title] = slideLines(slide);
  return html`
    <meta property="og:type" content="article">
    <meta property="og:title" content="${title}">
    <meta property="og:url" content="${url.href}">
    <meta property="og:image" content="${image.href}">
    <meta property="og:image:alt" content="${title}">
  `;
}

/** @param {Slide} slide @param {Assets} assets @param {string} requestUrl */
async function renderPreview(slide, assets, requestUrl) {
  const [title, ...details] = slideLines(slide);
  const artwork = slide.type === "cover" ? slide.figure : slide.type === "figure" ? slide : undefined;
  const figure = artwork && await imageFigure(artwork, assets, requestUrl, 900, 230);
  return textBox([
    textBox("searxiv", { fontSize: 26, color: "#525252" }),
    textBox(title ?? "", { fontSize: 54, margin: "20px 0", lineClamp: figure ? 2 : 3 }),
    ...(figure ? [figure] : []),
    ...(figure && artwork && slide.type === "cover"
      ? [textBox(coverFigureCredit(artwork.source), { fontSize: 22, color: "#525252", lineClamp: 2 })]
      : details.filter((line) => line !== undefined).filter(Boolean).slice(0, 5)
        .map((line) => textBox(line, { fontSize: 30, marginBottom: 12, lineClamp: 2 }))),
  ], {
    display: "flex", flexDirection: "column", width: "100%", height: "100%",
    backgroundColor: "#fff", color: "#171717", padding: 64, overflow: "hidden",
  });
}

/** @param {D1Database} db @param {string} arxivId */
function readPublishedContent(db, arxivId) {
  return db.prepare(`
    SELECT content FROM published_decks WHERE arxiv_id = ?
  `).bind(arxivId).first("content");
}

/** @param {D1Database} db @param {string} arxivId */
export async function readPublishedDeck(db, arxivId) {
  const content = await readPublishedContent(db, arxivId);
  if (typeof content !== "string") return undefined;
  const deck = /** @type {Deck} */ (JSON.parse(content));
  return { deck, content, revision: await previewRevision(content) };
}

/** @param {ArrayBuffer | Uint8Array<ArrayBuffer>} image @param {"hit" | "uri-miss" | "stale"} cache */
function imageResponse(image, cache) {
  return new globalThis.Response(image, { headers: {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Cache-Status": cache === "hit" ? "searxiv; hit" : `searxiv; fwd=${cache}; stored`,
  } });
}

/** @param {string} arxivId @param {number} number */
function previewPath(arxivId, number) {
  return `/api/og/${encodeURIComponent(arxivId)}/${number}`;
}

/** @param {SharingEnv["Bindings"]} env @param {string} requestUrl @param {string} key @param {string} revision */
async function storedSlideImage(env, requestUrl, key, revision) {
  const stored = await env.PREVIEW_IMAGES.get(key);
  if (stored?.customMetadata?.revision === revision) {
    return imageResponse(await stored.arrayBuffer(), "hit");
  }
  await stored?.body.cancel();

  const address = new globalThis.URL(key, requestUrl);
  address.searchParams.set("v", revision);
  const result = await env.PREVIEW_RENDERER.getByName(key).fetch(address.href);
  const response = /** @type {Response} */ (/** @type {unknown} */ (result));
  return new globalThis.Response(response.body, response);
}

/**
 * @param {SharingEnv["Bindings"]} env @param {string} requestUrl @param {string} arxivId
 * @param {number} number @param {string} revision
 */
export function storedPortrait(env, requestUrl, arxivId, number, revision) {
  return storedSlideImage(env, requestUrl, `/api/slide-images/${encodeURIComponent(arxivId)}/${number}`, revision);
}

previewRoutes.get("/:arxivId/:slide", async (c) => {
  const { arxivId, slide } = c.req.param();
  if (!/^[1-9][0-9]*$/.test(slide)) return c.notFound();
  const number = Number(slide);
  const current = await readPublishedDeck(c.env.DB, arxivId);
  if (!current?.deck.slides[number - 1]) return c.notFound();
  return storedSlideImage(c.env, c.req.url, previewPath(arxivId, number), current.revision);
});

/** @param {404 | 503} status */
function unavailableImage(status) {
  return new globalThis.Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

// Each image has one renderer across Worker isolates. Hits go straight to R2.
export class PreviewRenderer {
  /** @param {import("@cloudflare/workers-types").DurableObjectState} state @param {SharingEnv["Bindings"]} env */
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  /** @param {Request} request */
  fetch(request) {
    const { pathname: key, searchParams } = new globalThis.URL(request.url);
    const [, , format, encodedId, number] = key.split("/");
    const arxivId = decodeURIComponent(encodedId);
    return this.state.blockConcurrencyWhile(async () => {
      const current = await readPublishedDeck(this.env.DB, arxivId);
      const slide = current?.deck.slides[Number(number) - 1];
      if (!current || !slide) return unavailableImage(404);
      if (searchParams.get("v") !== current.revision) return unavailableImage(503);

      const stored = await this.env.PREVIEW_IMAGES.get(key);
      if (stored?.customMetadata?.revision === current.revision) {
        return imageResponse(await stored.arrayBuffer(), "hit");
      }
      await stored?.body.cancel();

      await embedFigure(slide, this.env.PREVIEW_IMAGES);
      const portrait = format === "slide-images";
      const layout = portrait
        ? await portraitSlide(current.deck, slide, arxivId, this.env.ASSETS, request.url)
        : await renderPreview(slide, this.env.ASSETS, request.url);
      const image = await renderSlideImage(layout, portrait);
      const latest = await readPublishedContent(this.env.DB, arxivId);
      if (latest !== current.content) {
        return unavailableImage(latest === null ? 404 : 503);
      }
      await this.env.PREVIEW_IMAGES.put(key, image, { customMetadata: { revision: current.revision } });
      return imageResponse(image, stored ? "stale" : "uri-miss");
    });
  }
}
