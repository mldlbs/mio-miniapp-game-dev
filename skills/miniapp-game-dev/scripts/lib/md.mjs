// Minimal markdown table parser for parity / reference-anchor validators.

export function stripMd(s) {
  return String(s == null ? '' : s)
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

function isSeparator(line) {
  const s = line.trim();
  if (!s.includes('-')) return false;
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(s);
}

/**
 * Parse every pipe table in a markdown document.
 * @returns {{header:string[], rows:string[][]}[]}
 */
export function parseTables(md) {
  const lines = String(md || '').split(/\r?\n/);
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.includes('|') && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const header = splitRow(line);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|') && lines[j].trim() !== '') {
        const cells = splitRow(lines[j]);
        // pad / trim to header width
        while (cells.length < header.length) cells.push('');
        rows.push(cells.slice(0, header.length));
        j++;
      }
      tables.push({ header, rows });
      i = j;
    } else {
      i++;
    }
  }
  return tables;
}

export function findTable(tables, predicate) {
  for (const t of tables) {
    if (predicate(t)) return t;
  }
  return null;
}
