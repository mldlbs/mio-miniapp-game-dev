// Browser-side probe: capture DOM skeleton / coarse geometry / computed style fingerprints.
// Usage (Playwright): const before = await page.evaluate(fs.readFileSync('probe-skeleton.js', 'utf8'));
// Usage (DevTools):   copy the IIFE result to JSON.
// Rules: ignores classes, text, data-* attributes; geometry rounded to 4px buckets;
//        style hash covers only background/color/borderRadius/boxShadow/fontSize/backgroundImage.
(() => {
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, LINK: 1, META: 1 };
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  };
  const items = [];
  const walk = (el, depth, path) => {
    if (!el || !el.tagName || SKIP[el.tagName]) return;
    items.push({ el: el, depth: depth, path: path });
    const kids = el.children || [];
    let k = 0;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (!c || !c.tagName || SKIP[c.tagName]) continue;
      walk(c, depth + 1, path + '.' + k);
      k++;
    }
  };
  if (typeof document !== 'undefined' && document.body) walk(document.body, 0, '0');

  const tree = [];
  const geom = [];
  const style = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const el = item.el;
    tree.push(item.path + ':' + el.tagName + (el.id ? '#' + el.id : ''));
    let r = { x: 0, y: 0, width: 0, height: 0 };
    try {
      r = el.getBoundingClientRect() || r;
    } catch (e) {}
    const visible = r.width > 0 && r.height > 0;
    if (!visible) continue;
    const q = (v) => Math.round(v / 4);
    geom.push(item.path + ':' + q(r.x) + ',' + q(r.y) + ',' + q(r.width) + ',' + q(r.height));
    let cs = null;
    try {
      cs = getComputedStyle(el);
    } catch (e) {}
    if (cs) {
      style.push(
        item.path + ':' + [
          cs.backgroundColor || '',
          cs.color || '',
          cs.borderRadius || '',
          cs.boxShadow || '',
          cs.fontSize || '',
          cs.backgroundImage || '',
        ].join(';')
      );
    }
  }
  return {
    version: 1,
    elements: items.length,
    visible: geom.length,
    treeHash: fnv(tree.join('|')),
    geomHash: fnv(geom.join('|')),
    styleHash: fnv(style.join('|')),
  };
})()
