import { defaultFont, render } from "@cf-wasm/og/workerd";
import { decodeBase64, encodeBase64 } from "hono/utils/encode";

/** @typedef {import("@cloudflare/workers-types").Fetcher} Assets */
/** @typedef {{ type: string, props: { style: Record<string, unknown>, children?: string | SlideImageElement[], src?: string } }} SlideImageElement */

export const portraitSize = { width: 1080, height: 1350 };

/** @param {string | SlideImageElement[]} children @param {Record<string, unknown>} style @returns {SlideImageElement} */
export function textBox(children, style) {
  return { type: "div", props: { style, children } };
}

/** @param {string} image @param {Assets} assets @param {string} requestUrl */
async function figureData(image, assets, requestUrl) {
  const data = /^data:(image\/(?:svg\+xml|png|jpeg))(;base64)?,(.+)$/s.exec(image);
  if (data) {
    const [, type, base64, payload] = data;
    if (type === "image/svg+xml") {
      const svg = base64 ? new globalThis.TextDecoder().decode(decodeBase64(payload)) : decodeURIComponent(payload);
      return `data:image/png;base64,${encodeBase64(await rasterizeSvg(svg))}`;
    }
    return base64 ? image : undefined;
  }
  const url = new globalThis.URL(requestUrl);
  const src = globalThis.URL.parse(image, url);
  if (!src || src.origin !== url.origin) return;
  const response = await assets.fetch(src.href);
  const type = response.headers.get("Content-Type")?.split(";")[0];
  if (!response.ok || !type || !["image/png", "image/jpeg", "image/svg+xml"].includes(type)) {
    await response.body?.cancel();
    return;
  }

  return type === "image/svg+xml"
    ? `data:image/png;base64,${encodeBase64(await rasterizeSvg(await response.text()))}`
    : `data:${type};base64,${encodeBase64(await response.arrayBuffer())}`;
}

/**
 * @param {import("./cover.js").CoverFigure} figure @param {Assets} assets @param {string} requestUrl
 * @param {number} maxWidth @param {number} maxHeight
 */
export async function imageFigure(figure, assets, requestUrl, maxWidth, maxHeight) {
  const src = await figureData(figure.image, assets, requestUrl);
  if (!src) return;
  const height = Math.min(maxHeight, maxWidth / figure.aspectRatio);
  return {
    type: "img",
    props: {
      src,
      style: { width: Math.max(1, height * figure.aspectRatio), height: Math.max(1, height), marginBottom: 12 },
    },
  };
}

/** @param {string} svg @param {string} [background] */
async function rasterizeSvg(svg, background) {
  const { Resvg } = await import("@cf-wasm/resvg");
  const font = await defaultFont.get();
  const rasterizer = await Resvg.async(svg, {
    background,
    font: font ? { fontBuffers: [new Uint8Array(font)], sansSerifFamily: "Noto Sans" } : undefined,
  });
  try {
    const image = rasterizer.render();
    try {
      return new Uint8Array(image.asPng()).buffer;
    } finally {
      image.free();
    }
  } finally {
    rasterizer.free();
  }
}

/** @param {SlideImageElement} layout @param {boolean} portrait */
export async function renderSlideImage(layout, portrait) {
  const rendered = render(layout, {
    ...(portrait ? { width: portraitSize.width, height: undefined } : {}),
    loadAdditionalAsset: () => [],
  });
  if (!portrait) return (await rendered.asPng()).image;

  // The viewBox keeps the full layout. A taller slide scales into the fixed PNG
  // viewport so that content and credits stay separate and inside the frame.
  const { image: svg } = await rendered.asSvg();
  const fitted = svg.replace(/^(<svg width="[^"]+" height=")[^"]+/, (_, prefix) => `${prefix}${portraitSize.height}`);
  return rasterizeSvg(fitted, "#fff");
}
