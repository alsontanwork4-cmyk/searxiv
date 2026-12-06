import { Hono } from "hono";
import { zipSync } from "fflate";
import { readPublishedDeck, storedPortrait } from "./sharing.js";

/** @type {Hono<import("./identity.js").GuestEnv & import("./sharing.js").SharingEnv>} */
export const downloadRoutes = new Hono();

downloadRoutes.use("/:arxivId/download/:slide?", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  if (!c.get("guest").account) {
    return c.json({ error: "Sign in with Google to download slides." }, 401);
  }
  await next();
});

/** @param {string} name @param {number} number */
function slideFilename(name, number) {
  return `${name}-slide-${String(number).padStart(2, "0")}.png`;
}

/** @param {string} arxivId */
function downloadName(arxivId) {
  return `searxiv-${arxivId.replaceAll("/", "-")}`;
}

downloadRoutes.get("/:arxivId/download/:slide", async (c) => {
  const { arxivId, slide } = c.req.param();
  const number = Number(slide);
  const current = await readPublishedDeck(c.env.DB, arxivId);
  if (!/^[1-9][0-9]*$/.test(slide) || !current?.deck.slides[number - 1]) {
    return c.json({ error: "Published slide not found." }, 404);
  }

  const image = await storedPortrait(c.env, c.req.url, arxivId, number, current.revision);
  if (!image.ok || !image.body) {
    return c.json({ error: "The slide is unavailable. Try again." }, image.status === 404 ? 404 : 503);
  }

  return c.body(image.body, 200, {
    "Content-Type": "image/png",
    "Content-Disposition": `attachment; filename="${slideFilename(downloadName(arxivId), number)}"`,
  });
});

downloadRoutes.get("/:arxivId/download", async (c) => {
  const arxivId = c.req.param("arxivId");
  const current = await readPublishedDeck(c.env.DB, arxivId);
  if (!current) return c.json({ error: "Published deck not found." }, 404);

  const name = downloadName(arxivId);
  /** @type {Record<string, Uint8Array>} */
  const files = {};
  for (const { number } of current.deck.slides) {
    const image = await storedPortrait(c.env, c.req.url, arxivId, number, current.revision);
    if (!image.ok) {
      await image.body?.cancel();
      return c.json({ error: "The deck is unavailable. Try again." }, image.status === 404 ? 404 : 503);
    }
    files[slideFilename(name, number)] = new Uint8Array(await image.arrayBuffer());
  }

  // A review can replace or unpublish a deck while its images are being collected.
  const latest = await readPublishedDeck(c.env.DB, arxivId);
  if (!latest) return c.json({ error: "Published deck not found." }, 404);
  if (latest.revision !== current.revision) return c.json({ error: "The deck changed. Try again." }, 503);

  const zip = /** @type {Uint8Array<ArrayBuffer>} */ (zipSync(files, { level: 0 }));
  return c.body(zip, 200, {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="${name}.zip"`,
  });
});
