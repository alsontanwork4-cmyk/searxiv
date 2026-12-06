// The MathJax implementation is bundled by the Worker. These declarations
// cover the subset it uses because the v3 declarations fail strict variance checks.
type SvgElement = { kind: string };
type SvgAdaptor = {
  firstChild(container: object): SvgElement;
  getAttribute(svg: SvgElement, name: string): string;
  setAttribute(svg: SvgElement, name: string, value: string): void;
  outerHTML(svg: SvgElement): string;
};

export function liteAdaptor(): SvgAdaptor;
export function RegisterHTMLHandler(adaptor: SvgAdaptor): void;
export class MathML {}
export class SVG {
  constructor(options: { fontCache: "none" });
}
export const mathjax: {
  document(text: string, options: { InputJax: MathML; OutputJax: SVG }): {
    convert(markup: string, options: { display: boolean }): object;
  };
};
