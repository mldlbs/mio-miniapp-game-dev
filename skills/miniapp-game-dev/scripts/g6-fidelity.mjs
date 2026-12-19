#!/usr/bin/env node
// G6 体验与保真门禁 — executable gate (zero dependencies).
// It can BLOCK a false "aligned / remade" claim; it never grants aesthetic approval.
//
// Usage:
//   node g6-fidelity.mjs --claim alignment \
//     --ref ref.png --impl impl.png \
//     --skeleton-before before.probe.json --skeleton-after after.probe.json \
//     --anchor 178-anchor.md --parity prd.md --gap delivery-gap.md \
//     [--out g6-report.json]
// Exit: 0 PASS (provisional, human aesthetic sign-off still required)
//       1 FAIL
//       2 BLOCKED (missing inputs / unreadable files)
//       3 usage error
import fs from 'node:fs';
import path from 'node:path';
import { decodePNG } from './lib/png.mjs';
import { parseTables, stripMd } from './lib/md.mjs';
import { compareProbes } from './lib/skeleton.mjs';

function getOpt(args, name, dflt) {
  // last occurrence wins (CLI override convention)
  let out = dflt;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && i + 1 < args.length) out = args[i + 1];
  }
  return out;
}

const args = process.argv.slice(2);
const opt = {
  claim: getOpt(args, '--claim', 'alignment'),
  ref: getOpt(args, '--ref', null),
  impl: getOpt(args, '--impl', null),
  skBefore: getOpt(args, '--skeleton-before', null),
  skAfter: getOpt(args, '--skeleton-after', null),
  anchor: getOpt(args, '--anchor', null),
  parity: getOpt(args, '--parity', null),
  gap: getOpt(args, '--gap', null),
  out: getOpt(args, '--out', null),
  maxDiffRatio: Number(getOpt(args, '--max-diff-ratio', '0.35')),
  maxGridDiff: Number(getOpt(args, '--max-grid-diff', '0.30')),
  minHistSim: Number(getOpt(args, '--min-hist-sim', '0.75')),
  pixelThreshold: Number(getOpt(args, '--pixel-threshold', '24')),
  grid: Number(getOpt(args, '--grid', '8')),
  blockThreshold: Number(getOpt(args, '--block-threshold', '32')),
};

const CLAIMS = ['alignment', 'remake', 'polish', 'none'];
if (!CLAIMS.includes(opt.claim)) {
  console.error(`usage error: --claim must be one of ${CLAIMS.join('|')}`);
  process.exit(3);
}
const REQUIRED = {
  alignment: ['pixel', 'skeleton', 'anchor', 'parity', 'gap'],
  remake: ['pixel', 'skeleton', 'anchor', 'parity', 'gap'],
  polish: ['pixel', 'gap'],
  none: [],
}[opt.claim];

const checks = [];
function add(id, status, detail, metrics) {
  const c = { id, status, detail };
  if (metrics) c.metrics = metrics;
  checks.push(c);
}

// ---------- pixel ----------
function pixelMetrics(refImg, implImg) {
  const { width, height } = refImg;
  const a = refImg.rgba;
  const b = implImg.rgba;
  const total = width * height;
  let diff = 0;
  let sumAbs = 0;
  const BINS = 64;
  const ha = new Float64Array(BINS);
  const hb = new Float64Array(BINS);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const dr = Math.abs(a[o] - b[o]);
    const dg = Math.abs(a[o + 1] - b[o + 1]);
    const db = Math.abs(a[o + 2] - b[o + 2]);
    if (Math.max(dr, dg, db) > opt.pixelThreshold) diff++;
    sumAbs += dr + dg + db;
    const ka = ((a[o] >> 6) << 4) | ((a[o + 1] >> 6) << 2) | (a[o + 2] >> 6);
    const kb = ((b[o] >> 6) << 4) | ((b[o + 1] >> 6) << 2) | (b[o + 2] >> 6);
    ha[ka]++;
    hb[kb]++;
  }
  let inter = 0;
  for (let k = 0; k < BINS; k++) inter += Math.min(ha[k], hb[k]);
  const histSim = inter / total;

  const G = opt.grid;
  let changed = 0;
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      const x0 = Math.floor((gx * width) / G);
      const x1 = Math.floor(((gx + 1) * width) / G);
      const y0 = Math.floor((gy * height) / G);
      const y1 = Math.floor(((gy + 1) * height) / G);
      let sr = 0, sg = 0, sb = 0, tr = 0, tg = 0, tb = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const o = (y * width + x) * 4;
          sr += a[o]; sg += a[o + 1]; sb += a[o + 2];
          tr += b[o]; tg += b[o + 1]; tb += b[o + 2];
          n++;
        }
      }
      if (!n) continue;
      const d = Math.max(
        Math.abs(sr / n - tr / n),
        Math.abs(sg / n - tg / n),
        Math.abs(sb / n - tb / n)
      );
      if (d > opt.blockThreshold) changed++;
    }
  }
  return {
    width,
    height,
    diffRatio: Number((diff / total).toFixed(4)),
    meanAbsDiff: Number((sumAbs / (total * 3)).toFixed(2)),
    histSim: Number(histSim.toFixed(4)),
    gridDiff: Number((changed / (G * G)).toFixed(4)),
    gridChanged: changed,
    gridTotal: G * G,
    thresholds: {
      maxDiffRatio: opt.maxDiffRatio,
      maxGridDiff: opt.maxGridDiff,
      minHistSim: opt.minHistSim,
      pixelThreshold: opt.pixelThreshold,
      grid: opt.grid,
      blockThreshold: opt.blockThreshold,
    },
  };
}

function runPixel() {
  const required = REQUIRED.includes('pixel');
  if (!opt.ref && !opt.impl) {
    add('pixel', required ? 'BLOCKED' : 'SKIP', 'missing --ref / --impl screenshots');
    return;
  }
  if (!opt.ref || !opt.impl) {
    add('pixel', 'BLOCKED', `need both --ref and --impl (got ref=${opt.ref || '-'} impl=${opt.impl || '-'})`);
    return;
  }
  try {
    const refImg = decodePNG(fs.readFileSync(opt.ref));
    const implImg = decodePNG(fs.readFileSync(opt.impl));
    if (refImg.width !== implImg.width || refImg.height !== implImg.height) {
      add(
        'pixel',
        'FAIL',
        `viewport mismatch: ref ${refImg.width}x${refImg.height} vs impl ${implImg.width}x${implImg.height} (必须同视口同尺寸真截图)`,
        { refSize: [refImg.width, refImg.height], implSize: [implImg.width, implImg.height] }
      );
      return;
    }
    const m = pixelMetrics(refImg, implImg);
    const fails = [];
    if (m.diffRatio > opt.maxDiffRatio) fails.push(`diffRatio ${m.diffRatio} > ${opt.maxDiffRatio}`);
    if (m.gridDiff > opt.maxGridDiff) fails.push(`gridDiff ${m.gridDiff} > ${opt.maxGridDiff}`);
    if (m.histSim < opt.minHistSim) fails.push(`histSim ${m.histSim} < ${opt.minHistSim}`);
    if (fails.length) add('pixel', 'FAIL', fails.join('; '), m);
    else add('pixel', 'PASS', `diffRatio ${m.diffRatio}, gridDiff ${m.gridDiff}, histSim ${m.histSim}`, m);
  } catch (err) {
    add('pixel', 'BLOCKED', `cannot read screenshots: ${err.message}`);
  }
}

// ---------- skeleton / reskin ----------
function runSkeleton() {
  const required = REQUIRED.includes('skeleton');
  if (!opt.skBefore && !opt.skAfter) {
    add('skeleton', required ? 'BLOCKED' : 'SKIP', 'missing --skeleton-before / --skeleton-after probe JSON');
    return;
  }
  if (!opt.skBefore || !opt.skAfter) {
    add('skeleton', 'BLOCKED', 'need both --skeleton-before and --skeleton-after');
    return;
  }
  try {
    const a = JSON.parse(fs.readFileSync(opt.skBefore, 'utf8'));
    const b = JSON.parse(fs.readFileSync(opt.skAfter, 'utf8'));
    const r = compareProbes(a, b);
    const m = {
      verdict: r.verdict,
      treeChanged: r.treeChanged,
      geomChanged: r.geomChanged,
      styleChanged: r.styleChanged,
      before: { treeHash: a.treeHash, geomHash: a.geomHash, styleHash: a.styleHash },
      after: { treeHash: b.treeHash, geomHash: b.geomHash, styleHash: b.styleHash },
    };
    if (r.verdict === 'SKELETON_CHANGED') {
      add('skeleton', 'PASS', `骨架/几何已变（${r.detail}）`, m);
    } else if (r.verdict === 'RESKIN') {
      if (opt.claim === 'polish') {
        add('skeleton', 'PASS', 'RESKIN 检测命中，但 claim=polish（只允许称调色/打磨，不得称重做/对齐完成）', m);
      } else {
        add('skeleton', 'FAIL', `换皮：DOM 骨架与几何未变，仅样式变化（${r.detail}）`, m);
      }
    } else {
      add('skeleton', 'FAIL', `NO_CHANGE：骨架、几何、样式均无变化，不得称重做/对齐（${r.detail}）`, m);
    }
  } catch (err) {
    add('skeleton', 'BLOCKED', `cannot compare probes: ${err.message}`);
  }
}

// ---------- reference anchor table ----------
const TIERS = new Set(['骨架级', '皮肤级', '内容量级', '手感级', 'skeleton', 'skin', 'content', 'feel']);
function normTier(cell) {
  const s = stripMd(cell).toLowerCase().split(/[（(\s/]/)[0].replace(/级$/, (m) => m);
  if (TIERS.has(s)) return s;
  if (s === 'skeleton' || s === 'skin' || s === 'content' || s === 'feel') return s;
  return null;
}

function runAnchor() {
  const required = REQUIRED.includes('anchor');
  if (!opt.anchor) {
    add('anchor', required ? 'BLOCKED' : 'SKIP', 'missing --anchor reference-anchor.md');
    return;
  }
  try {
    const md = fs.readFileSync(opt.anchor, 'utf8');
    const tables = parseTables(md);
    const t = tables.find(
      (x) => x.header.some((h) => h.includes('差距层级')) && x.header.some((h) => h.includes('参考截图'))
    );
    if (!t) {
      add('anchor', 'FAIL', '参考锚定表缺失：未找到含「参考截图」与「差距层级」列的表格');
      return;
    }
    if (!t.rows.length) {
      add('anchor', 'FAIL', '参考锚定表无数据行');
      return;
    }
    const tierIdx = t.header.findIndex((h) => h.includes('差距层级'));
    const shotIdx = t.header.findIndex((h) => h.includes('参考截图'));
    const dir = path.dirname(path.resolve(opt.anchor));
    const problems = [];
    const tierCount = {};
    for (let i = 0; i < t.rows.length; i++) {
      const row = t.rows[i];
      const tier = normTier(row[tierIdx]);
      if (!tier) problems.push(`row ${i + 1}: 差距层级非法「${stripMd(row[tierIdx])}」（只允许 骨架级/皮肤级/内容量级/手感级）`);
      else tierCount[tier] = (tierCount[tier] || 0) + 1;
      const shotCell = row[shotIdx] || '';
      const tokens = shotCell.match(/[^\s|`()\[\]{}，,；;]+\.(?:png|jpe?g|webp)/gi) || [];
      if (!tokens.length) {
        problems.push(`row ${i + 1}: 参考截图列缺真截图路径（「${stripMd(shotCell)}」）`);
      } else {
        const found = tokens.some((tok) => {
          const cands = path.isAbsolute(tok) ? [tok] : [path.resolve(dir, tok), path.resolve(process.cwd(), tok)];
          return cands.some((p) => fs.existsSync(p));
        });
        if (!found) problems.push(`row ${i + 1}: 参考截图文件不存在（${tokens.join(', ')}）`);
      }
    }
    const m = { rows: t.rows.length, tiers: tierCount, problems };
    if (problems.length) add('anchor', 'FAIL', problems.join(' | '), m);
    else add('anchor', 'PASS', `锚定表 ${t.rows.length} 行，层级 ${JSON.stringify(tierCount)}`, m);
  } catch (err) {
    add('anchor', 'BLOCKED', `cannot read anchor: ${err.message}`);
  }
}

// ---------- parity table ----------
const STATUSES = new Set(['have', 'partial', 'missing', 'non-goal']);
const PLACEHOLDERS = new Set(['', '-', '--', '—', '–', '无', 'none', 'n/a', 'na', '忽略', '略', 'todo?']);

function runParity() {
  const required = REQUIRED.includes('parity');
  if (!opt.parity) {
    add('parity', required ? 'BLOCKED' : 'SKIP', 'missing --parity prd.md');
    return;
  }
  try {
    const md = fs.readFileSync(opt.parity, 'utf8');
    const tables = parseTables(md);
    const t = tables.find(
      (x) => x.header.some((h) => h.includes('状态')) && x.header.some((h) => h.includes('参考') || h.includes('处置') || h.includes('我们有'))
    );
    if (!t) {
      add('parity', 'FAIL', 'parity 表缺失：未找到含「参考 / 状态 / 处置」列的表格');
      return;
    }
    if (!t.rows.length) {
      add('parity', 'FAIL', 'parity 表无数据行');
      return;
    }
    const statusIdx = t.header.findIndex((h) => h.includes('状态'));
    let dispIdx = t.header.findIndex((h) => h.includes('处置'));
    if (dispIdx < 0) dispIdx = t.header.length - 1;
    const problems = [];
    const counts = { have: 0, partial: 0, missing: 0, 'non-goal': 0 };
    for (let i = 0; i < t.rows.length; i++) {
      const row = t.rows[i];
      const raw = stripMd(row[statusIdx]).toLowerCase().replace(/\s+/g, '');
      const status = raw === 'nongoal' || raw === 'non_goal' ? 'non-goal' : raw;
      if (!STATUSES.has(status)) {
        problems.push(`row ${i + 1}: 状态非法「${stripMd(row[statusIdx])}」（只允许 have/partial/missing/non-goal）`);
        continue;
      }
      counts[status]++;
      if (status === 'missing') {
        const disp = stripMd(row[dispIdx]);
        if (PLACEHOLDERS.has(disp.toLowerCase())) {
          problems.push(`row ${i + 1}: missing 无处置（必须进 backlog 或标 non-goal）`);
        }
      }
    }
    const m = { rows: t.rows.length, counts, problems };
    if (problems.length) add('parity', 'FAIL', problems.join(' | '), m);
    else add('parity', 'PASS', `parity ${t.rows.length} 行 ${JSON.stringify(counts)}`, m);
  } catch (err) {
    add('parity', 'BLOCKED', `cannot read parity: ${err.message}`);
  }
}

// ---------- delivery gap checklist (four questions) ----------
const GAP_QUESTIONS = [
  { key: 'gap-what', label: '对照目标还差什么', re: /还差什么|还差哪些|对照目标|差距清单/ },
  { key: 'gap-better', label: '哪一项玩家可见变好', re: /玩家可见|可见变好|哪一项.{0,12}变好/ },
  { key: 'gap-evidence', label: '哪些绿门禁不能证明体验', re: /不能证明|证据边界|绿门禁|绿的.{0,6}不能/ },
  { key: 'gap-next', label: '下一步补齐顺序', re: /下一步|补齐顺序/ },
];

function runGap() {
  const required = REQUIRED.includes('gap');
  if (!opt.gap) {
    add('gap', required ? 'BLOCKED' : 'SKIP', 'missing --gap delivery-gap.md');
    return;
  }
  try {
    const md = fs.readFileSync(opt.gap, 'utf8');
    const missing = GAP_QUESTIONS.filter((q) => !q.re.test(md));
    const m = { present: GAP_QUESTIONS.length - missing.length, total: GAP_QUESTIONS.length, missing: missing.map((q) => q.label) };
    if (missing.length) add('gap', 'FAIL', `差距清单四问缺：${missing.map((q) => q.label).join('、')}`, m);
    else add('gap', 'PASS', '差距清单四问齐全', m);
  } catch (err) {
    add('gap', 'BLOCKED', `cannot read gap checklist: ${err.message}`);
  }
}

runPixel();
runSkeleton();
runAnchor();
runParity();
runGap();

let verdict = 'PASS';
if (checks.some((c) => c.status === 'FAIL')) verdict = 'FAIL';
else if (checks.some((c) => c.status === 'BLOCKED')) verdict = 'BLOCKED';
else if (!checks.some((c) => c.status === 'PASS')) verdict = 'BLOCKED';

const report = {
  gate: 'G6',
  tool: 'g6-fidelity.mjs',
  version: 1,
  claim: opt.claim,
  verdict,
  aestheticSignoff: 'human-required',
  note: '脚本只能拦截换皮/缺证据/不同视口，不能签发审美通过；G6=PASS 仍需真人终审。',
  generatedAt: new Date().toISOString(),
  inputs: {
    ref: opt.ref, impl: opt.impl,
    skeletonBefore: opt.skBefore, skeletonAfter: opt.skAfter,
    anchor: opt.anchor, parity: opt.parity, gap: opt.gap,
  },
  checks,
};

if (opt.out) {
  fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
  fs.writeFileSync(opt.out, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

console.log(`G6 体验与保真门禁  verdict=${verdict}  claim=${opt.claim}`);
for (const c of checks) {
  console.log(`[${c.status}] ${c.id}: ${c.detail}`);
}
console.log(`aesthetic_signoff=${report.aestheticSignoff}（脚本只能拦截，不能签发审美通过）`);
if (opt.out) console.log(`report: ${opt.out}`);

process.exit(verdict === 'PASS' ? 0 : verdict === 'FAIL' ? 1 : 2);
