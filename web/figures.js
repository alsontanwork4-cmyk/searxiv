import { sha256 } from "hono/utils/crypto";
import { slideFigure } from "./cover.js";
import { findAccount } from "./account.js";
import { isReviewer } from "./review.js";

/** @typedef {import("@cloudflare/workers-types").R2Bucket} R2Bucket */

const storedPath = /^\/figures\/[a-f0-9]{64}\.png$/;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

/** The pipeline normalizes figures to 8-bit, non-interlaced RGB or RGBA. @param {ArrayBuffer} data */
async function validPng(data) {
  const bytes = new Uint8Array(data);
  const view = new DataView(data);
  if (data.byteLength < 57 || view.getBigUint64(0) !== 0x89504e470d0a1a0an ||
      view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return false;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height || width > 2048 || height > 2048 || bytes[24] !== 8 ||
      ![2, 6].includes(bytes[25]) || bytes[26] || bytes[27] || bytes[28]) return false;

  const compressed = [];
  let ended = false;
  for (let offset = 8; offset < bytes.length;) {
    if (offset + 12 > bytes.length) return false;
    const size = view.getUint32(offset);
    const end = offset + size + 12;
    if (end > bytes.length) return false;
    let crc = -1;
    for (let i = offset + 4; i < end - 4; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    if ((~crc >>> 0) !== view.getUint32(end - 4)) return false;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === "IDAT") {
      if (!size || compressed.length >= 1024) return false;
      compressed.push(bytes.subarray(offset + 8, end - 4));
    } else if (type === "IEND") {
      if (size || end !== bytes.length) return false;
      ended = true;
    } else if (offset !== 8) return false;
    offset = end;
  }
  if (!ended || !compressed.length) return false;
  const stride = 1 + width * (bytes[25] === 2 ? 3 : 4);
  let total = 0;
  const pixels = new globalThis.Blob(compressed).stream().pipeThrough(new globalThis.DecompressionStream("deflate"));
  for await (const block of pixels) {
    if (total + block.length > stride * height) return false;
    for (let row = Math.ceil(total / stride) * stride - total; row < block.length; row += stride) {
      if (block[row] > 4) return false;
    }
    total += block.length;
  }
  return total === stride * height;
}

/** @type {import("hono").Handler<import("./ingest.js").IngestEnv>} */
export async function uploadFigure(c) {
  if (c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase() !== "image/png") {
    return c.json({ error: "Expected image/png." }, 415);
  }
  const data = await c.req.arrayBuffer();
  if (!await validPng(data).catch(() => false)) return c.json({ error: "Invalid pipeline PNG." }, 422);
  const digest = await sha256(data);
  if (!digest) throw new Error("Figures need SHA-256.");
  const image = `/figures/${digest}.png`;
  await c.env.PREVIEW_IMAGES.put(image, data);
  return c.json({ image }, 201);
}

/** @type {import("hono").Handler<import("./review.js").ReviewEnv & import("./sharing.js").SharingEnv>} */
export async function serveFigure(c) {
  c.header("Cache-Control", "private, no-store");
  const image = c.req.path;
  if (!storedPath.test(image)) return c.notFound();
  const published = await c.env.DB.prepare(`
    SELECT 1 FROM published_decks WHERE instr(content, ?1) AND (
      json_extract(content, '$.slides[0].figure.image') = ?1 OR EXISTS (
        SELECT 1 FROM json_each(content, '$.slides') s WHERE json_extract(s.value, '$.image') = ?1 OR json_extract(s.value, '$.figure.image') = ?1
      )
    ) LIMIT 1
  `).bind(image).first();
  if (!published && !await isReviewer(c.env, (await findAccount(c))?.id)) return c.notFound();
  const object = await c.env.PREVIEW_IMAGES.get(image);
  if (!object) return c.notFound();
  // The address is a hash of the bytes. An hour keeps swiping instant and still honours a withdrawal the same day.
  if (published) c.header("Cache-Control", "private, max-age=3600, immutable");
  return c.body(await object.arrayBuffer(), 200, { "Content-Type": "image/png" });
}

/** Inline only on a fresh copy of a published slide for preview, download or offline use.
 * @param {import("./deck.js").Slide} slide @param {R2Bucket} bucket */
export async function embedFigure(slide, bucket) {
  const figure = slideFigure(slide);
  if (!figure || !storedPath.test(figure.image)) return;
  const object = await bucket.get(figure.image);
  if (!object) throw new Error("Stored figure is missing.");
  const bytes = new Uint8Array(await object.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += 32768) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 32768));
  }
  figure.image = "data:image/png;base64," + globalThis.btoa(binary);
}
