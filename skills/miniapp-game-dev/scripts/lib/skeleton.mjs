// DOM skeleton fingerprint comparison (reskin detection).
// Probe JSONs come from scripts/probe-skeleton.js evaluated inside a real browser page.
// Static HTML fallback compares tag trees only (no geometry / computed style).

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

/**
 * Compare two probe outputs.
 * Verdicts:
 *   SKELETON_CHANGED — DOM tree or coarse geometry changed (not a reskin)
 *   RESKIN           — tree + geometry identical, only visual style changed
 *   NO_CHANGE        — tree + geometry + style all identical
 */
export function compareProbes(a, b) {
  for (const [label, p] of [['before', a], ['after', b]]) {
    if (!p || typeof p !== 'object') throw new Error(`probe ${label}: not an object`);
    for (const k of ['treeHash', 'geomHash', 'styleHash']) {
      if (typeof p[k] !== 'string' || !p[k]) throw new Error(`probe ${label}: missing ${k}`);
    }
  }
  if (a.treeHash !== b.treeHash || a.geomHash !== b.geomHash) {
    return {
      verdict: 'SKELETON_CHANGED',
      detail: `tree ${a.treeHash}->${b.treeHash}, geom ${a.geomHash}->${b.geomHash}`,
      treeChanged: a.treeHash !== b.treeHash,
      geomChanged: a.geomHash !== b.geomHash,
      styleChanged: a.styleHash !== b.styleHash,
    };
  }
  if (a.styleHash !== b.styleHash) {
    return {
      verdict: 'RESKIN',
      detail: `tree/geom identical (${a.treeHash}/${a.geomHash}), only style changed ${a.styleHash}->${b.styleHash}`,
      treeChanged: false,
      geomChanged: false,
      styleChanged: true,
    };
  }
  return {
    verdict: 'NO_CHANGE',
    detail: 'tree/geom/style all identical',
    treeChanged: false,
    geomChanged: false,
    styleChanged: false,
  };
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/**
 * Static HTML fallback: tag-tree fingerprint ignoring classes, text, styles.
 */
export function treeFromHtml(html) {
  const clean = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*)>/g;
  const toks = [];
  let depth = 0;
  let m;
  while ((m = re.exec(clean))) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    if (closing) {
      depth = Math.max(0, depth - 1);
      toks.push(`C:${tag}@${depth}`);
      continue;
    }
    const selfClose = /\/\s*$/.test(attrs) || VOID_TAGS.has(tag);
    const idm = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs);
    toks.push(`O:${tag}${idm ? '#' + idm[1] : ''}@${depth}`);
    if (!selfClose) depth++;
  }
  return { hash: fnv1a(toks.join('|')), tokens: toks.length };
}
