import { defaultFont, render } from "@cf-wasm/og/workerd";
import { Hono } from "hono";
import { html } from "hono/html";
import { sha256 } from "hono/utils/crypto";
import { encodeBase64 } from "hono/utils/encode";
import { slideLines } from "./deck-text.js";
import { protectGuestWrite } from "./protection.js";

/** @typedef {import("./deck.js").Slide} Slide */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {{ type: string, props: { style?: Record<string, unknown>, children?: string | PreviewElement[], src?: string } }} PreviewElement */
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

const rendererVersion = 1;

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

/** @param {string | PreviewElement[]} children @param {Record<string, unknown>} style @returns {PreviewElement} */
function textBox(children, style) {
  return { type: "div", props: { style, children } };
}

/** @param {import("./deck.js").FigureSlide} slide @param {Assets} assets @param {string} requestUrl */
async function previewFigure(slide, assets, requestUrl) {
  const url = new globalThis.URL(requestUrl);
  const src = globalThis.URL.parse(slide.image, url);
  if (!src || src.origin !== url.origin) return;
  const response = await assets.fetch(src.href);
  const type = response.headers.get("Content-Type")?.split(";")[0];
  if (!response.ok || !type || !["image/png", "image/jpeg", "image/svg+xml"].includes(type)) {
    await response.body?.cancel();
    return;
  }

  const height = Math.min(230, 900 / slide.aspectRatio);
  const srcData = type === "image/svg+xml"
    ? `data:image/png;base64,${encodeBase64(await rasterizeFigure(await response.text()))}`
    : `data:${type};base64,${encodeBase64(await response.arrayBuffer())}`;
  return {
    type: "img",
    props: {
      src: srcData,
      style: { width: Math.max(1, height * slide.aspectRatio), height: Math.max(1, height), marginBottom: 12 },
    },
  };
}

/** @param {string} svg */
async function rasterizeFigure(svg) {
  // Rasterize the figure with its font before embedding it in the preview.
  const { Resvg } = await import("@cf-wasm/resvg");
  const font = await defaultFont.get();
  const rasterizer = await Resvg.async(svg, {
    font: font ? { fontBuffers: [new Uint8Array(font)], sansSerifFamily: "Noto Sans" } : undefined,
  });
  try {
    const image = rasterizer.render();
    try {
      return image.asPng().buffer;
    } finally {
      image.free();
    }
  } finally {
    rasterizer.free();
  }
}

/** @param {Slide} slide @param {Assets} assets @param {string} requestUrl */
async function renderPreview(slide, assets, requestUrl) {
  const [title, ...details] = slideLines(slide);
  const figure = slide.type === "figure" ? await previewFigure(slide, assets, requestUrl) : undefined;
  const preview = textBox([
    textBox("searxiv", { fontSize: 26, color: "#525252" }),
    textBox(title ?? "", { fontSize: 54, margin: "20px 0", lineClamp: 3 }),
    ...(figure ? [figure] : []),
    ...details.filter((line) => line !== undefined).filter(Boolean).slice(0, 5)
      .map((line) => textBox(line, { fontSize: 30, marginBottom: 12, lineClamp: 2 })),
  ], {
    display: "flex", flexDirection: "column", width: "100%", height: "100%",
    backgroundColor: "#fff", color: "#171717", padding: 64, overflow: "hidden",
  });

  const { image } = await render(preview, { loadAdditionalAsset: () => [] }).asPng();
  return image;
}

/** @param {D1Database} db @param {string} arxivId */
function readPublishedContent(db, arxivId) {
  return db.prepare(`
    SELECT content FROM published_decks WHERE arxiv_id = ?
  `).bind(arxivId).first("content");
}

/** @param {D1Database} db @param {string} arxivId @param {number} number */
async function readPublishedSlide(db, arxivId, number) {
  const content = await readPublishedContent(db, arxivId);
  if (typeof content !== "string") return undefined;
  const deck = /** @type {Deck} */ (JSON.parse(content));
  const slide = deck.slides[number - 1];
  if (slide) return { slide, content, revision: await previewRevision(content) };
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

previewRoutes.get("/:arxivId/:slide", async (c) => {
  const { arxivId, slide } = c.req.param();
  if (!/^[1-9][0-9]*$/.test(slide)) return c.notFound();
  const number = Number(slide);
  const current = await readPublishedSlide(c.env.DB, arxivId, number);
  if (!current) return c.notFound();

  const key = previewPath(arxivId, number);
  const stored = await c.env.PREVIEW_IMAGES.get(key);
  if (stored?.customMetadata?.revision === current.revision) {
    return imageResponse(await stored.arrayBuffer(), "hit");
  }
  await stored?.body.cancel();

  const address = new globalThis.URL(key, c.req.url);
  const result = await c.env.PREVIEW_RENDERER.getByName(key).fetch(address.href);
  const response = /** @type {Response} */ (/** @type {unknown} */ (result));
  return new globalThis.Response(response.body, response);
});

// Each image has one renderer across Worker isolates. Hits go straight to R2.
export class PreviewRenderer {
  /** @param {import("@cloudflare/workers-types").DurableObjectState} state @param {SharingEnv["Bindings"]} env */
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  /** @param {Request} request */
  fetch(request) {
    const { pathname: key } = new globalThis.URL(request.url);
    const [, , , encodedId, number] = key.split("/");
    const arxivId = decodeURIComponent(encodedId);
    return this.state.blockConcurrencyWhile(async () => {
      const current = await readPublishedSlide(this.env.DB, arxivId, Number(number));
      if (!current) return new globalThis.Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

      const stored = await this.env.PREVIEW_IMAGES.get(key);
      if (stored?.customMetadata?.revision === current.revision) {
        return imageResponse(await stored.arrayBuffer(), "hit");
      }
      await stored?.body.cancel();

      const image = await renderPreview(current.slide, this.env.ASSETS, request.url);
      const latest = await readPublishedContent(this.env.DB, arxivId);
      if (latest !== current.content) {
        return new globalThis.Response(null, {
          status: latest === null ? 404 : 503,
          headers: { "Cache-Control": "no-store" },
        });
      }
      await this.env.PREVIEW_IMAGES.put(key, image, { customMetadata: { revision: current.revision } });
      return imageResponse(image, stored ? "stale" : "uri-miss");
    });
  }
}
