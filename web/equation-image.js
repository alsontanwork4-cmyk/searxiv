import { encodeBase64 } from "hono/utils/encode";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { MathML } from "mathjax-full/js/input/mathml.js";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { mathMarkup } from "./rich-slides.js";
import { textBox } from "./slide-image.js";

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const mathDocument = mathjax.document("", { InputJax: new MathML(), OutputJax: new SVG({ fontCache: "none" }) });

/**
 * Use the reader's MathML so scripts, fractions and symbols keep their mathematical layout.
 * @param {string} latex @param {number} fontSize @param {number} maxWidth @param {boolean} [display]
 * @returns {import("./slide-image.js").SlideImageElement}
 */
export function equationImage(latex, fontSize, maxWidth, display = false) {
  const markup = mathMarkup(latex, display)?.match(/<math\b[\s\S]+<\/math>/)?.[0];
  if (!markup) return textBox(latex, { fontSize });

  const svg = adaptor.firstChild(mathDocument.convert(markup, { display }));
  const [, , unitsWide, unitsHigh] = adaptor.getAttribute(svg, "viewBox").split(" ").map(Number);
  if (!(unitsWide > 0 && unitsHigh > 0)) return textBox(latex, { fontSize });
  const scale = Math.min(fontSize / 1000, maxWidth / unitsWide, 310 / unitsHigh);
  const width = Math.max(1, unitsWide * scale);
  const height = Math.max(1, unitsHigh * scale);
  adaptor.setAttribute(svg, "width", String(width));
  adaptor.setAttribute(svg, "height", String(height));
  const data = new globalThis.TextEncoder().encode(adaptor.outerHTML(svg));
  return {
    type: "img",
    props: {
      src: `data:image/svg+xml;base64,${encodeBase64(data.buffer)}`,
      style: { width, height },
    },
  };
}
