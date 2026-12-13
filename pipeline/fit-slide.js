// Browser-measured line boxes catch clipped copy and collisions with positioned notes.
() => {
  // The transcript must include all copy, including numbers, as selectable text.
  for (const el of document.querySelectorAll('*')) {
    for (const pseudo of ['::before', '::after']) {
      const content = getComputedStyle(el, pseudo).content;
      if (!['normal', 'none', '""'].includes(content) && /[\p{L}\p{N}]/u.test(content)) return false;
    }
  }
  const nodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const parent = node.parentElement;
    if (!node.data.trim() || parent.closest('style, title, desc, defs')) continue;
    if (parent instanceof HTMLElement && !parent.checkVisibility({opacityProperty:true, visibilityProperty:true})) return false;
    if (getComputedStyle(parent).color === 'rgba(0, 0, 0, 0)' && !parent.closest('svg')) return false;
    nodes.push(node);
  }
  const anchored = Array.from(document.body.querySelectorAll('*')).filter(el =>
    el instanceof HTMLElement && ['absolute', 'fixed'].includes(getComputedStyle(el).position) && el.innerText.trim());
  function fits() {
    const lines = [];
    const range = new Range();
    for (const node of nodes) {
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        if (r.left < -1 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight - 5) return false;
        if (lines.some(b => Math.min(b.right, r.right) - Math.max(b.left, r.left) > 3 &&
            Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 0.3 * Math.min(b.height, r.height))) return false;
        for (const block of anchored) {
          if (block.contains(node)) continue;
          const b = block.getBoundingClientRect();
          if (r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left) return false;
        }
        lines.push(r);
      }
    }
    return true;
  }
  if (fits()) return true;
  // Grow the layout viewport and scale it back into the same portrait, keeping
  // the model's margins, illustrations and relative type sizes together.
  const root = document.body.children.length === 1 ? document.body.firstElementChild : document.body;
  for (const factor of [0.96, 0.92, 0.88, 0.84, 0.8]) {
    root.style.zoom = String(factor);
    root.style.width = innerWidth / factor + 'px';
    root.style.height = innerHeight / factor + 'px';
    if (fits()) return true;
  }
  return false;
}
