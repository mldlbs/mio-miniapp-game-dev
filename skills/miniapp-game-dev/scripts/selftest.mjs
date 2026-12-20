#!/usr/bin/env node
// Negative + positive self-test for the executable gate scripts.
// Every check must be able to FAIL on bad input; a gate that never fails is decoration.
// Run: node selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodePNG, decodePNG } from './lib/png.mjs';
import { compareProbes } from './lib/skeleton.mjs';
import {
  canonicalBundle, sha256File, sha256Bytes, canonicalLineBytes, lineHashOf, chainGenesis, makeRunId, seededPRNG,
} from './lib/bench.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-gates-'));

let total = 0;
let failed = 0;
function test(name, fn) {
  total++;
  try {
    fn();
    console.log(`ok ${total} - ${name}`);
  } catch (e) {
    failed++;
    console.log(`not ok ${total} - ${name}\n  ${String(e && e.message ? e.message : e).replace(/\n/g, '\n  ')}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg || 'eq'}: expected ${expected}, got ${actual}`);
}
function run(script, args, cwd) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { cwd: cwd || tmp, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '', stderr: r.stderr || '' };
}
function write(name, content) {
  const p = path.join(tmp, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}

// ---------- fixtures ----------
function solidPNG(w, h, [r, g, b]) {
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r; buf[i * 4 + 1] = g; buf[i * 4 + 2] = b; buf[i * 4 + 3] = 255;
  }
  return encodePNG(w, h, buf);
}
function scenePNG(w, h, bg, rect, rectColor) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inRect = x >= rect[0] && x < rect[0] + rect[2] && y >= rect[1] && y < rect[1] + rect[3];
      const c = inRect ? rectColor : bg;
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
    }
  }
  return encodePNG(w, h, buf);
}

const imgSame = solidPNG(48, 48, [30, 30, 60]);
const imgOther = scenePNG(48, 48, [240, 230, 210], [20, 20, 10, 10], [20, 20, 20]);
const imgSmall = solidPNG(32, 32, [30, 30, 60]);
fs.writeFileSync(path.join(tmp, 'ref.png'), imgSame);
fs.writeFileSync(path.join(tmp, 'impl-same.png'), imgSame);
fs.writeFileSync(path.join(tmp, 'impl-other.png'), imgOther);
fs.writeFileSync(path.join(tmp, 'impl-small.png'), imgSmall);

const probeBase = { version: 1, elements: 10, visible: 10, treeHash: 'aaaa1111', geomHash: 'bbbb2222', styleHash: 'cccc3333' };
const probeReskin = { ...probeBase, styleHash: 'dddd4444' };
const probeChanged = { ...probeBase, treeHash: 'eeee5555', geomHash: 'ffff6666', styleHash: 'dddd4444' };
const pBase = write('probes/base.json', JSON.stringify(probeBase));
const pReskin = write('probes/reskin.json', JSON.stringify(probeReskin));
const pChanged = write('probes/changed.json', JSON.stringify(probeChanged));

fs.writeFileSync(path.join(tmp, 'shot.png'), imgSame);
const anchorOk = write('anchor-ok.md', [
  '# 参考锚定表',
  '',
  '| 页/屏 | 参考截图 | 目标形态（骨架级） | 参考 token | 我们现状 | 差距层级 |',
  '|---|---|---|---|---|---|',
  '| 主页 | shot.png | 中央大立绘卡占半屏 | #0a0a0f / r16 | 表格布局 | 骨架级 |',
  '| 任务 | shot.png | 卡片列表 | #1c1c29 | 无 | 内容量级 |',
].join('\n'));
const anchorBadTier = write('anchor-bad-tier.md', [
  '| 页/屏 | 参考截图 | 差距层级 |',
  '|---|---|---|',
  '| 主页 | shot.png | 大改 |',
].join('\n'));
const anchorNoFile = write('anchor-no-file.md', [
  '| 页/屏 | 参考截图 | 差距层级 |',
  '|---|---|---|',
  '| 主页 | missing-shot.png | 骨架级 |',
].join('\n'));

const parityOk = write('parity-ok.md', [
  '| 参考系统 | 参考有 | 我们有 | 状态 | 处置 |',
  '|---|---|---|---|---|',
  '| 任务 | 每日任务 | 无 | missing | backlog: P-12 |',
  '| 图鉴 | 有 | 有 | have | - |',
  '| 联机 | 有 | 无 | non-goal | 单人优先 |',
].join('\n'));
const parityBad = write('parity-bad.md', [
  '| 参考系统 | 参考有 | 我们有 | 状态 | 处置 |',
  '|---|---|---|---|---|',
  '| 任务 | 每日任务 | 无 | missing | - |',
].join('\n'));

const gapOk = write('gap-ok.md', [
  '- 对照目标还差什么：主页骨架级布局未改。',
  '- 哪一项玩家可见变好：暂无。',
  '- 哪些门禁是绿的但不能证明体验：11/11 门禁绿，仅证明没坏。',
  '- 下一步补齐顺序：先骨架再内容量再皮肤。',
].join('\n'));
const gapBad = write('gap-bad.md', [
  '- 对照目标还差什么：主页骨架级布局未改。',
  '- 哪一项玩家可见变好：暂无。',
  '- 哪些门禁是绿的但不能证明体验：门禁全绿。',
].join('\n'));

function g6(extra) {
  return run('g6-fidelity.mjs', [
    '--ref', 'ref.png', '--impl', 'impl-same.png',
    '--skeleton-before', pBase, '--skeleton-after', pChanged,
    '--anchor', anchorOk, '--parity', parityOk, '--gap', gapOk,
    ...extra,
  ]);
}

// ---------- png codec ----------
test('png: encode/decode roundtrip', () => {
  const img = decodePNG(fs.readFileSync(path.join(tmp, 'ref.png')));
  eq(img.width, 48, 'width');
  eq(img.height, 48, 'height');
  eq(img.rgba.length, 48 * 48 * 4, 'rgba length');
  eq(img.rgba[0], 30, 'r');
});

// ---------- g6: pass case ----------
test('g6: valid evidence -> PASS + report written', () => {
  const out = path.join(tmp, 'g6-pass.json');
  const r = g6(['--out', out]);
  eq(r.code, 0, `exit (${r.out})`);
  assert(r.out.includes('verdict=PASS'), 'verdict PASS');
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(rep.gate, 'G6');
  eq(rep.verdict, 'PASS');
  eq(rep.aestheticSignoff, 'human-required');
  eq(rep.checks.length, 5);
});

// ---------- g6: reskin / no-change ----------
test('g6: style-only change -> FAIL (reskin)', () => {
  const r = run('g6-fidelity.mjs', [
    '--ref', 'ref.png', '--impl', 'impl-same.png',
    '--skeleton-before', pBase, '--skeleton-after', pReskin,
    '--anchor', anchorOk, '--parity', parityOk, '--gap', gapOk,
  ]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('[FAIL] skeleton') && r.out.includes('换皮'), 'reskin flagged');
});

test('g6: identical probes -> FAIL (NO_CHANGE)', () => {
  const r = run('g6-fidelity.mjs', [
    '--ref', 'ref.png', '--impl', 'impl-same.png',
    '--skeleton-before', pBase, '--skeleton-after', pBase,
    '--anchor', anchorOk, '--parity', parityOk, '--gap', gapOk,
  ]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('NO_CHANGE'), 'no change flagged');
});

test('g6: polish claim allows reskin but PASS note says polish only', () => {
  const r = run('g6-fidelity.mjs', [
    '--claim', 'polish', '--ref', 'ref.png', '--impl', 'impl-same.png',
    '--skeleton-before', pBase, '--skeleton-after', pReskin, '--gap', gapOk,
  ]);
  eq(r.code, 0, `exit (${r.out})`);
  assert(r.out.includes('claim=polish'), 'polish claim');
});

// ---------- g6: pixel ----------
test('g6: viewport mismatch -> FAIL', () => {
  const r = run('g6-fidelity.mjs', [
    '--ref', 'ref.png', '--impl', 'impl-small.png',
    '--skeleton-before', pBase, '--skeleton-after', pChanged,
    '--anchor', anchorOk, '--parity', parityOk, '--gap', gapOk,
  ]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('viewport mismatch'), 'mismatch reported');
});

test('g6: visually different same-size screenshots -> FAIL', () => {
  const r = run('g6-fidelity.mjs', [
    '--ref', 'ref.png', '--impl', 'impl-other.png',
    '--skeleton-before', pBase, '--skeleton-after', pChanged,
    '--anchor', anchorOk, '--parity', parityOk, '--gap', gapOk,
  ]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('[FAIL] pixel'), 'pixel fail');
});

// ---------- g6: anchor / parity / gap negatives ----------
test('g6: invalid gap tier -> FAIL anchor', () => {
  const r = g6(['--anchor', anchorBadTier]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('[FAIL] anchor'), 'anchor fail');
});

test('g6: missing reference screenshot file -> FAIL anchor', () => {
  const r = g6(['--anchor', anchorNoFile]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('参考截图文件不存在'), 'missing shot flagged');
});

test('g6: parity missing without disposition -> FAIL parity', () => {
  const r = g6(['--parity', parityBad]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('[FAIL] parity'), 'parity fail');
});

test('g6: gap checklist missing one question -> FAIL gap', () => {
  const r = g6(['--gap', gapBad]);
  eq(r.code, 1, `exit (${r.out})`);
  assert(r.out.includes('[FAIL] gap'), 'gap fail');
});

test('g6: missing all inputs -> BLOCKED exit 2', () => {
  const r = run('g6-fidelity.mjs', ['--claim', 'alignment']);
  eq(r.code, 2, `exit (${r.out})`);
  assert(r.out.includes('verdict=BLOCKED'), 'blocked');
});

// ---------- skeleton-hash CLI ----------
test('skeleton-hash: probe reskin -> exit 1', () => {
  const r = run('skeleton-hash.mjs', ['--before', pBase, '--after', pReskin, '--json']);
  eq(r.code, 1, `exit (${r.out})`);
  const j = JSON.parse(r.stdout);
  eq(j.verdict, 'RESKIN');
});

test('skeleton-hash: probe skeleton changed -> exit 0', () => {
  const r = run('skeleton-hash.mjs', ['--before', pBase, '--after', pChanged, '--json']);
  eq(r.code, 0, `exit (${r.out})`);
  eq(JSON.parse(r.stdout).verdict, 'SKELETON_CHANGED');
});

test('skeleton-hash: static html same tag tree different classes -> exit 1 SUSPECT', () => {
  const a = write('html/a.html', '<body><div class="x"><p>hello</p><button>go</button></div></body>');
  const b = write('html/b.html', '<body><div class="y z"><p>bye</p><button>go2</button></div></body>');
  const r = run('skeleton-hash.mjs', ['--before-html', a, '--after-html', b, '--json']);
  eq(r.code, 1, `exit (${r.out})`);
  eq(JSON.parse(r.stdout).verdict, 'SUSPECT_SKELETON_UNCHANGED');
});

test('skeleton-hash: static html tag tree changed -> exit 0', () => {
  const a = write('html/a.html', '<body><div class="x"><p>hello</p></div></body>');
  const b = write('html/c.html', '<body><section><h1>hi</h1><p>hello</p></section></body>');
  const r = run('skeleton-hash.mjs', ['--before-html', a, '--after-html', b, '--json']);
  eq(r.code, 0, `exit (${r.out})`);
  eq(JSON.parse(r.stdout).verdict, 'SKELETON_CHANGED');
});

// ---------- probe-skeleton.js in fake DOM ----------
test('probe-skeleton: real IIFE detects style-only reskin in fake DOM', () => {
  const code = fs.readFileSync(path.join(HERE, 'probe-skeleton.js'), 'utf8');
  const probe = new Function('document', 'getComputedStyle', 'return (' + code + ')');
  const mk = (tag, style, rect, children) => ({
    tagName: tag, id: '', children: children || [],
    getBoundingClientRect: () => rect,
    _style: style,
  });
  const rect = (x, y, w, h) => ({ x, y, width: w, height: h });
  const baseStyle = { backgroundColor: 'rgb(10,10,15)', color: 'rgb(240,240,240)', borderRadius: '8px', boxShadow: 'none', fontSize: '14px', backgroundImage: 'none' };
  const newStyle = { ...baseStyle, backgroundColor: 'rgb(250,240,220)', borderRadius: '16px' };
  const makeDom = (bgStyle, withExtra) => {
    const kids = [
      mk('DIV', bgStyle, rect(0, 0, 390, 80)),
      mk('BUTTON', bgStyle, rect(10, 700, 370, 48)),
    ];
    if (withExtra) kids.push(mk('SECTION', bgStyle, rect(0, 100, 390, 500)));
    return { body: mk('BODY', bgStyle, rect(0, 0, 390, 844), kids) };
  };
  const getStyle = (el) => el._style;
  const p1 = probe(makeDom(baseStyle, false), getStyle);
  const p2 = probe(makeDom(newStyle, false), getStyle);
  const p3 = probe(makeDom(newStyle, true), getStyle);
  eq(compareProbes(p1, p2).verdict, 'RESKIN', 'style-only should be RESKIN');
  eq(compareProbes(p1, p3).verdict, 'SKELETON_CHANGED', 'added node should be SKELETON_CHANGED');
});

// ---------- workline-lock ----------
test('workline-lock: single-writer conflict refused', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'lock-'));
  let r = run('workline-lock.mjs', ['register', '--line', 'line-a', '--file', 'src/merge.js'], cwd);
  eq(r.code, 0, `register A (${r.out})`);
  r = run('workline-lock.mjs', ['register', '--line', 'line-b', '--file', 'src/merge.js'], cwd);
  eq(r.code, 1, `conflict B (${r.out})`);
  r = run('workline-lock.mjs', ['check', '--line', 'line-b', '--file', 'src/merge.js'], cwd);
  eq(r.code, 1, `check conflict (${r.out})`);
  r = run('workline-lock.mjs', ['register', '--line', 'line-b', '--file', 'src/other.js'], cwd);
  eq(r.code, 0, `register B other (${r.out})`);
});

test('workline-lock: build lock exclusive + release + stale takeover', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'lock-'));
  run('workline-lock.mjs', ['register', '--line', 'a', '--file', 'src/a.js'], cwd);
  run('workline-lock.mjs', ['register', '--line', 'b', '--file', 'src/b.js'], cwd);
  let r = run('workline-lock.mjs', ['acquire-build', '--line', 'a'], cwd);
  eq(r.code, 0, `acquire A (${r.out})`);
  r = run('workline-lock.mjs', ['acquire-build', '--line', 'b'], cwd);
  eq(r.code, 1, `B blocked (${r.out})`);
  r = run('workline-lock.mjs', ['release-build', '--line', 'b'], cwd);
  eq(r.code, 1, `B cannot release A (${r.out})`);
  r = run('workline-lock.mjs', ['release-build', '--line', 'a'], cwd);
  eq(r.code, 0, `release A (${r.out})`);
  // simulate stale holder (started long ago; stale is time-based because CLI pids are short-lived)
  const lockFile = path.join(cwd, '.studio-lock.json');
  const data = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  data.build = { owner: 'ghost', callerPid: 1, startedAt: new Date(0).toISOString(), startedAtMs: 0 };
  fs.writeFileSync(lockFile, JSON.stringify(data));
  r = run('workline-lock.mjs', ['acquire-build', '--line', 'b'], cwd);
  eq(r.code, 0, `stale takeover (${r.out})`);
  assert(r.out.includes('stale') || r.stderr.includes('stale'), 'stale note');
});

test('workline-lock: seal requires build lock, verify detects drift', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'lock-'));
  const artifact = path.join(cwd, 'dist', 'index.html');
  fs.mkdirSync(path.dirname(artifact), { recursive: true });
  fs.writeFileSync(artifact, '<html>v1</html>');
  run('workline-lock.mjs', ['register', '--line', 'a', '--file', 'src/a.js'], cwd);
  let r = run('workline-lock.mjs', ['seal', '--line', 'a', '--artifact', artifact], cwd);
  eq(r.code, 1, `seal without lock refused (${r.out})`);
  r = run('workline-lock.mjs', ['acquire-build', '--line', 'a'], cwd);
  eq(r.code, 0, `acquire (${r.out})`);
  r = run('workline-lock.mjs', ['seal', '--line', 'a', '--artifact', artifact], cwd);
  eq(r.code, 0, `seal (${r.out})`);
  r = run('workline-lock.mjs', ['verify', '--artifact', artifact], cwd);
  eq(r.code, 0, `verify ok (${r.out})`);
  fs.writeFileSync(artifact, '<html>v2 rebuilt by another line</html>');
  r = run('workline-lock.mjs', ['verify', '--artifact', artifact], cwd);
  eq(r.code, 1, `drift detected (${r.out})`);
  assert(r.out.includes('DRIFT'), 'drift message');
  r = run('workline-lock.mjs', ['verify', '--artifact', path.join(cwd, 'nope.html')], cwd);
  eq(r.code, 2, `missing artifact (${r.out})`);
});

// ---------- studio-gate (constraint engine runner) ----------
function writeManifest(name, obj) {
  return write(name, JSON.stringify(obj, null, 2));
}

test('studio-gate: all gates pass -> PASS exit 0 + report', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-ok.json', {
    version: 1,
    project: 'fixture',
    require: ['G2', 'G6'],
    gates: [
      { id: 'G2', name: 'unit', cmd: 'node -e "process.exit(0)"' },
      { id: 'G6', name: 'fidelity', cmd: 'node -e "console.log(\'verdict=PASS\'); process.exit(0)"' },
    ],
  });
  const out = path.join(cwd, 'gates.json');
  const r = run('studio-gate.mjs', ['--manifest', mf, '--out', out, '--cwd', cwd], cwd);
  eq(r.code, 0, `exit (${r.out})`);
  assert(r.out.includes('verdict=PASS'), 'verdict PASS');
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(rep.verdict, 'PASS');
  eq(rep.gates.length, 2);
  eq(rep.missingRequired.length, 0);
});

test('studio-gate: one gate fails -> FAIL exit 1, other gates still run', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-fail.json', {
    version: 1,
    require: ['G2', 'G6'],
    gates: [
      { id: 'G2', name: 'unit', cmd: 'node -e "process.exit(0)"' },
      { id: 'G6', name: 'fidelity', cmd: 'node -e "console.log(\'boom\'); process.exit(1)"' },
      { id: 'WL', name: 'workline', cmd: 'node -e "process.exit(0)"' },
    ],
  });
  const out = path.join(cwd, 'gates.json');
  const r = run('studio-gate.mjs', ['--manifest', mf, '--out', out, '--cwd', cwd], cwd);
  eq(r.code, 1, `exit (${r.out})`);
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(rep.verdict, 'FAIL');
  eq(rep.gates.length, 3, 'all gates executed');
  eq(rep.gates.find((g) => g.id === 'WL').status, 'PASS');
  assert(rep.gates.find((g) => g.id === 'G6').outputTail.includes('boom'), 'output captured');
});

test('studio-gate: blocked exit code 2 -> BLOCKED exit 2', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-blocked.json', {
    version: 1,
    require: ['G6'],
    gates: [
      { id: 'G6', name: 'fidelity', cmd: 'node -e "process.exit(2)"' },
    ],
  });
  const r = run('studio-gate.mjs', ['--manifest', mf, '--cwd', cwd], cwd);
  eq(r.code, 2, `exit (${r.out})`);
  assert(r.out.includes('verdict=BLOCKED'), 'BLOCKED');
});

test('studio-gate: missing required gate -> BLOCKED (never PASS)', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-missing.json', {
    version: 1,
    require: ['G2', 'G6'],
    gates: [{ id: 'G2', name: 'unit', cmd: 'node -e "process.exit(0)"' }],
  });
  const out = path.join(cwd, 'gates.json');
  const r = run('studio-gate.mjs', ['--manifest', mf, '--out', out, '--cwd', cwd], cwd);
  eq(r.code, 2, `exit (${r.out})`);
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(rep.verdict, 'BLOCKED');
  assert(rep.missingRequired.includes('G6'), 'G6 listed missing');
});

test('studio-gate: timeout -> FAIL with timedOut flag', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-timeout.json', {
    version: 1,
    gates: [{ id: 'SLOW', name: 'slow', cmd: 'node -e "setTimeout(()=>{}, 1200)"', timeoutMs: 200 }],
  });
  const out = path.join(cwd, 'gates.json');
  const r = run('studio-gate.mjs', ['--manifest', mf, '--out', out, '--cwd', cwd], cwd);
  eq(r.code, 1, `exit (${r.out})`);
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(rep.verdict, 'FAIL');
  eq(rep.gates[0].timedOut, true);
});

test('studio-gate: invalid manifest -> usage error exit 3', () => {
  const cwd = fs.mkdtempSync(path.join(tmp, 'engine-'));
  const mf = writeManifest('engine-bad.json', { version: 1, gates: [] });
  const r = run('studio-gate.mjs', ['--manifest', mf, '--cwd', cwd], cwd);
  eq(r.code, 3, `exit (${r.out})`);
});

// ---------- ui-kit (assets/ui-kit) ----------
function makeFakeDom() {
  function El(tagName) {
    this.tagName = String(tagName).toUpperCase();
    this.id = '';
    this.className = '';
    this.textContent = '';
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.parentNode = null;
    this._rect = { x: 0, y: 0, width: 100, height: 44 };
    this._style = { backgroundColor: 'rgb(10,10,15)', color: 'rgb(240,240,240)', borderRadius: '10px', boxShadow: 'none', fontSize: '14px', backgroundImage: 'none' };
    const self = this;
    this.style = { setProperty: function (k, v) { self.style[k] = v; } };
  }
  El.prototype.appendChild = function (c) {
    if (c && c.tagName) this.children.push(c);
    if (c && c.nodeType === 3) this.textContent += c.textContent;
    if (c) c.parentNode = this;
    return c;
  };
  El.prototype.setAttribute = function (k, v) {
    this.attributes[k] = String(v);
    if (k === 'id') this.id = String(v);
  };
  El.prototype.addEventListener = function (ev, fn) {
    (this.listeners[ev] = this.listeners[ev] || []).push(fn);
  };
  El.prototype.getBoundingClientRect = function () { return this._rect; };
  El.prototype.replaceChildren = function () {
    this.children = [];
    this.textContent = '';
    for (let i = 0; i < arguments.length; i++) this.appendChild(arguments[i]);
  };
  El.prototype.remove = function () {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
    }
  };
  El.prototype.querySelectorAll = function () { return []; };
  El.prototype.click = function () {
    (this.listeners.click || []).forEach((fn) => fn());
  };
  const document = {
    body: new El('body'),
    documentElement: { scrollWidth: 390, clientWidth: 390, scrollHeight: 844, clientHeight: 844 },
    createElement: (t) => new El(t),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t), tagName: null }),
  };
  const getComputedStyle = (el) => el._style;
  return { El, document, getComputedStyle };
}
const uiKitPath = path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.js');
function loadUI(dom) {
  const code = fs.readFileSync(uiKitPath, 'utf8');
  const win = {};
  new Function('window', 'document', 'getComputedStyle', code)(win, dom.document, dom.getComputedStyle);
  return win.StudioUI;
}

test('ui-kit: h/render + Grid/CTA/TabBar DOM structure and handlers', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const H = UI.h, C = UI.components;
  const tapped = [];
  const grid = C.Grid({
    cols: 5,
    cells: [{ state: 'ready' }, { state: 'empty' }],
    onTap: (i, c) => tapped.push([i, c.state]),
  });
  eq(grid.className, 'se-grid');
  eq(grid.style['--se-cols'], '5');
  eq(grid.children.length, 2);
  eq(grid.children[0].attributes['data-state'], 'ready');
  grid.children[0].click();
  eq(tapped[0][0], 0);
  eq(tapped[0][1], 'ready');
  const cta = C.CTA({ label: '合灵', sub: 'Lv.3', onClick: () => tapped.push(['cta']) });
  eq(cta.className, 'se-cta');
  eq(cta.children[0].textContent, '合灵');
  cta.click();
  eq(tapped[1][0], 'cta');
  const tabs = C.TabBar({ active: 1, tabs: [{ icon: 'a' }, { icon: 'b', badge: true }, { icon: 'c' }] });
  eq(tabs.children.length, 3);
  eq(tabs.children[1].attributes['data-active'], '1');
  eq(tabs.children[1].children.length, 2, 'badge node present');
  const root = new dom.El('div');
  UI.render(root, grid);
  eq(root.children.length, 1);
});

test('ui-kit: toast priority queue preempts, requeues, milestone uses separate channel', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const toastRoot = new dom.El('div');
  const msRoot = new dom.El('div');
  const timers = [];
  const schedule = (fn, ms) => {
    const rec = { fn, ms, run: false, cancelled: false };
    timers.push(rec);
    return () => { rec.cancelled = true; };
  };
  const flush = (ms) => {
    const t = timers.find((x) => !x.run && !x.cancelled && (ms == null || x.ms === ms));
    if (!t) return false;
    t.run = true;
    t.fn();
    return true;
  };
  const t = UI.createToasts({ root: toastRoot, milestoneRoot: msRoot, schedule });
  t.show('A', { priority: 1, duration: 100 });
  eq(t.activeInfo().text, 'A');
  t.show('B', { priority: 1, duration: 100 });
  eq(t.activeInfo().queued, 1, 'B queued behind A');
  t.show('C', { priority: 2, duration: 100 });
  eq(t.activeInfo().text, 'C', 'high preempts low');
  eq(t.activeInfo().priority, 2);
  eq(t.activeInfo().queued, 2, 'preempted A requeued at front + B');
  t.show('Lv.4', { priority: 3 });
  eq(t.activeInfo().milestone, 'Lv.4', 'milestone recorded');
  eq(t.activeInfo().text, 'C', 'milestone does not overwrite toast channel');
  eq(msRoot.children[0].textContent, 'Lv.4');
  eq(toastRoot.children[0].textContent, 'C');
  flush(100); // C expires -> A resumes
  eq(t.activeInfo().text, 'A', 'preempted A resumes first');
  flush(100); // A expires -> B
  eq(t.activeInfo().text, 'B');
  flush(100); // B expires
  eq(t.activeInfo().text, null);
  flush(2600); // milestone expires
  eq(t.activeInfo().milestone, null);
  eq(msRoot.children.length, 0);
});

test('ui-kit: audit flags overflow and small tap targets, passes clean app', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  dom.document.documentElement = { scrollWidth: 400, clientWidth: 390, scrollHeight: 844, clientHeight: 844 };
  const badRoot = {
    querySelectorAll: () => [{ className: 'tiny', getBoundingClientRect: () => ({ x: 0, y: 0, width: 20, height: 20 }) }],
  };
  const a = UI.audit({ root: badRoot });
  eq(a.ok, false);
  assert(a.issues.some((x) => x.code === 'scroll-x'), 'scroll-x flagged');
  assert(a.issues.some((x) => x.code === 'tap-target'), 'tap-target flagged');
  dom.document.documentElement = { scrollWidth: 390, clientWidth: 390, scrollHeight: 844, clientHeight: 844 };
  const okRoot = {
    querySelectorAll: () => [{ getBoundingClientRect: () => ({ x: 0, y: 0, width: 48, height: 48 }) }],
  };
  const b = UI.audit({ root: okRoot });
  eq(b.ok, true, JSON.stringify(b.issues));
  eq(b.tapChecked, 1);
});

test('ui-kit: StudioUI.probe() matches scripts/probe-skeleton.js output', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const { El, document } = dom;
  const body = document.body;
  const wrap = new El('div');
  wrap.className = 'se-app';
  wrap._rect = { x: 0, y: 0, width: 390, height: 844 };
  const card = new El('section');
  card.id = 'hero';
  card._rect = { x: 12, y: 16, width: 366, height: 300 };
  card._style = { backgroundColor: 'rgb(28,28,41)', color: 'rgb(243,241,234)', borderRadius: '22px', boxShadow: 'none', fontSize: '15px', backgroundImage: 'linear-gradient(red, blue)' };
  const btn = new El('button');
  btn._rect = { x: 24, y: 700, width: 342, height: 54 };
  btn._style = { backgroundColor: 'rgb(240,198,81)', color: 'rgb(42,29,0)', borderRadius: '16px', boxShadow: '0 4px 0 rgb(184,138,18)', fontSize: '18px', backgroundImage: 'none' };
  card.appendChild(btn);
  wrap.appendChild(card);
  body.appendChild(wrap);

  const probeCode = fs.readFileSync(path.join(HERE, 'probe-skeleton.js'), 'utf8');
  const p1 = new Function('document', 'getComputedStyle', 'return (' + probeCode + ')')(document, dom.getComputedStyle);
  const p2 = UI.probe();
  eq(JSON.stringify(p2), JSON.stringify(p1), 'probe outputs must be identical');
  assert(p2.elements >= 3 && p2.visible === p2.elements, `elements=${p2.elements} visible=${p2.visible}`);
});

test('ui-kit: css tokens + zero-scroll shell + dual toast channels present; demo wires kit', () => {
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.css'), 'utf8');
  for (const s of ['--se-gold', '--se-r-lg', '.se-app', 'overflow: hidden', '.se-toast-layer', '.se-milestone-layer', '.se-rarity-epic', 'prefers-reduced-motion']) {
    assert(css.includes(s), `css missing ${s}`);
  }
  const demo = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'demo.html'), 'utf8');
  for (const s of ['ui-kit.css', 'ui-kit.js', 'StudioUI', 'se-app', 'createToasts', '__uiKitDemo']) {
    assert(demo.includes(s), `demo missing ${s}`);
  }
});

// ---------- ui-kit: DUCK-extracted pages/components ----------
function findAll(node, cls, out) {
  out = out || [];
  if (!node) return out;
  if (node.className && String(node.className).split(/\s+/).includes(cls)) out.push(node);
  if (!node.children) return out;
  for (const c of node.children) findAll(c, cls, out);
  return out;
}

test('ui-kit: DUCK pages.home renders hero card, dots, progress, rails', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const P = UI.pages;
  const page = P.home({
    level: 5, rarity: 'uncommon', value: '429.43', bubble: 'feed',
    dots: ['done', 'current', 'locked'], badge: 5, progress: 0.5, pills: ['5/5', 'x'],
  });
  const heroes = findAll(page, 'se-duck-hero');
  eq(heroes.length, 1);
  eq(heroes[0].attributes['data-rarity'], 'uncommon');
  eq(findAll(page, 'se-lv-tag')[0].textContent, 'LVL 5');
  eq(findAll(page, 'se-bubble')[0].textContent, 'feed');
  const dots = findAll(page, 'se-dot');
  eq(dots.length, 3);
  eq(dots[1].attributes['data-state'], 'current');
  eq(findAll(page, 'se-pill').length, 2);
  eq(findAll(page, 'se-rail-btn').length, 4);
});

test('ui-kit: DUCK pages.eggs renders 25 cells with rarity/state + tap select', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const cells = [];
  for (let i = 0; i < 25; i++) cells.push(i === 0 ? { state: 'empty', rarity: 'none' } : { state: 'gem', rarity: 'purple' });
  let tapped = null;
  const page = UI.pages.eggs({ cells, onTap: (i) => { tapped = i; } });
  const eggs = findAll(page, 'se-egg');
  eq(eggs.length, 25);
  eq(eggs[0].attributes['data-state'], 'empty');
  eq(eggs[1].attributes['data-rarity'], 'purple');
  eggs[3].click();
  eq(tapped, 3);
  assert(findAll(page, 'se-night-banner').length === 1, 'night banner');
});

test('ui-kit: DUCK pages.market renders tabs, rarity filter, card, countdown', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const page = UI.pages.market({
    tabs: ['DUCKS', 'GODS'],
    filters: [
      { label: 'UNCOMMON', tone: 'uncommon' }, { label: 'RARE', tone: 'rare' },
      { label: 'EPIC', tone: 'epic' }, { label: 'LEGENDARY', tone: 'legend' },
    ],
    activeFilter: 1,
    card: { title: 'X', price: '45', seller: 'S', tone: 'rare' },
    countdown: { time: '08.22', price: '281.5K' },
  });
  eq(findAll(page, 'se-market-tab').length, 2);
  const filters = findAll(page, 'se-rarity-filter-item');
  eq(filters.length, 4);
  eq(filters[1].attributes['data-tone'], 'rare');
  eq(filters[1].attributes['data-active'], '1');
  eq(findAll(page, 'se-market-card')[0].attributes['data-tone'], 'rare');
  eq(findAll(page, 'se-countdown-time')[0].textContent, '08.22');
});

test('ui-kit: DUCK pages.tasks renders subtabs, slots, task rows', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const page = UI.pages.tasks({
    itemsTitle: 'ITEMS (27)',
    slots: [{ tone: 'gold', count: 1 }, { tone: 'blue', count: 5 }, { tone: 'pink', count: 1 }, { count: '+12' }],
    rows: [
      { title: 'A', progress: 0.4, progressText: '4/10', actionLabel: 'GO' },
      { title: 'B', progress: 1, progressText: '10/10', actionLabel: 'CLAIM', state: 'done' },
    ],
  });
  const subs = findAll(page, 'se-subtab');
  eq(subs.length, 3);
  eq(subs[0].attributes['data-active'], '1');
  eq(findAll(page, 'se-red-dot').length, 1, 'challenge dot');
  eq(findAll(page, 'se-item-slot').length, 4);
  const rows = findAll(page, 'se-task-row');
  eq(rows.length, 2);
  eq(findAll(rows[1], 'se-task-btn')[0].attributes['data-state'], 'done');
  eq(findAll(rows[0], 'se-bar-fill')[0].style.width, '40%');
});

test('ui-kit: DUCK pages.collections renders 4 collectors + 2-col series cards', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const page = UI.pages.collections({
    collectors: [{ name: 'A', score: 1 }, { name: 'B', score: 2 }, { name: 'C', score: 3 }, { name: 'D', score: '→' }],
    cards: [
      { name: 'S1', tone: 'gold', dots: [1, 1, 0], rewards: [{ kind: 'corn', value: '1K' }, { kind: 'star', value: '300' }], redDot: true },
      { name: 'S2', tone: 'blue', dots: [0, 0, 0], locked: true },
    ],
  });
  eq(findAll(page, 'se-collector').length, 4);
  eq(findAll(page, 'se-collection-grid').length, 1);
  const cards = findAll(page, 'se-collection-card');
  eq(cards.length, 2);
  eq(cards[0].attributes['data-tone'], 'gold');
  eq(cards[1].attributes['data-locked'], '1');
  eq(findAll(cards[0], 'se-cdot').length, 3);
  eq(findAll(cards[0], 'se-collection-reward').length, 2);
});

test('ui-kit: DUCK pass/race/goos/inventory components render skeleton', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const pass = UI.pages.pass({
    ticker: 'T', tiers: ['A', 'B', 'C'], activeTier: 1,
    card: { tier: 'blue', title: 'CARD', perks: ['p1', 'p2', 'p3'], ctaLabel: 'GO' },
  });
  eq(findAll(pass, 'se-pass-tier').length, 3);
  eq(findAll(pass, 'se-pass-card')[0].attributes['data-tier'], 'blue');
  eq(findAll(pass, 'se-check-item').length, 3);

  const race = UI.pages.race({
    title: 'RACE', sub: 'S',
    track: { title: 'PACK', chip: 665, nodes: [{ value: '1' }, { value: '2', active: true }], ctaLabel: 'WHEEL' },
  });
  eq(findAll(race, 'se-race-node').length, 2);
  eq(findAll(race, 'se-race-node')[1].attributes['data-active'], '1');
  eq(findAll(race, 'se-race-chip')[0].textContent, '665');

  const goos = UI.pages.goos({ segs: ['A', 'B', 'C'], title: 'GOD', sub: 's', pill: 'P', cost: '50', ctaLabel: 'GET' });
  assert(findAll(goos, 'se-goos-card').length === 1, 'goos card');
  eq(findAll(goos, 'se-seg-item').length, 3);

  const inv = UI.components.InventorySheet({ open: true, title: 'ITEM', lines: ['l1', 'l2'], actions: [{ label: 'A' }, { label: 'B', disabled: true }] });
  eq(findAll(inv, 'se-sheet-layer')[0].attributes['data-open'], '1');
  eq(findAll(inv, 'se-inv-lines')[0].children.length, 2);
  eq(findAll(inv, 'se-cta')[1].attributes['data-state'], 'disabled');
});

test('ui-kit: DuckTabBar 5 tabs with labels/tones/badges', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const bar = UI.components.DuckTabBar({
    active: 2,
    tabs: [
      { label: '市场', tone: 'orange' }, { label: '蛋', tone: 'shell', badge: 14 },
      { label: '鸭子', tone: 'gold' }, { label: 'GOOS', tone: 'gray' }, { label: '任务', tone: 'red', badge: 4 },
    ],
  });
  const tabs = findAll(bar, 'se-tab-duck');
  eq(tabs.length, 5);
  eq(findAll(tabs[2], 'se-tab-label')[0].textContent, '鸭子');
  eq(tabs[2].attributes['data-active'], '1');
  eq(findAll(tabs[1], 'se-tab-badge')[0].textContent, '14');
  eq(tabs[0].attributes['data-tone'], 'orange');
});

test('ui-kit: demo wires DUCK pages + tabs + tokens present in css', () => {
  const demo = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'demo.html'), 'utf8');
  for (const s of ['DuckTabBar', 'DuckTopBar', 'pages', 'se-app', '__uiKitDemo', 'ui-kit.css', 'ui-kit.js']) {
    assert(demo.includes(s), `demo missing ${s}`);
  }
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.css'), 'utf8');
  for (const s of ['--se-frame-green', '#3c641d', '#f0c651', '#f9cd17', '#66ccff', '#e00c3f', '#292365', '#1c1c29', '.se-duck-hero', '.se-egg-grid', '.se-collection-grid', '.se-race-track', '.se-tabbar-duck']) {
    assert(css.includes(s), `css missing ${s}`);
  }
});

test('ui-kit: TaskGroup collapsed shows maxRows + clipped + "+N", expanded shows all', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const rows = [
    { title: 'a', progress: 1, progressText: '1/1', state: 'done' },
    { title: 'b', progress: 0.5, progressText: '5/10' },
    { title: 'c', progress: 0.2, progressText: '2/10' },
    { title: 'd', progress: 0, progressText: '0/10' },
  ];
  const closed = UI.components.TaskGroup({ title: 'G', desc: 'D', rows, expanded: false });
  eq(closed.className, 'se-task-group');
  eq(closed.attributes['data-expanded'], '0');
  eq(closed.attributes['data-overflow'], '1');
  eq(findAll(closed, 'se-task-row').length, 2);
  eq(findAll(closed, 'se-task-group-head')[0].attributes['aria-expanded'], 'false');
  eq(findAll(closed, 'se-task-group-body')[0].attributes['data-clipped'], '1');
  eq(findAll(closed, 'se-task-group-more')[0].textContent, '+2');
  eq(findAll(closed, 'se-task-group-desc')[0].textContent, 'D');
  const open = UI.components.TaskGroup({ title: 'G', rows, expanded: true });
  eq(open.attributes['data-expanded'], '1');
  eq(findAll(open, 'se-task-row').length, 4);
  eq(findAll(open, 'se-task-group-head')[0].attributes['aria-expanded'], 'true');
  eq(findAll(open, 'se-task-group-body')[0].attributes['data-clipped'], '0');
  eq(findAll(open, 'se-task-group-more').length, 0);
  const small = UI.components.TaskGroup({ title: 'S', rows: rows.slice(0, 2), expanded: false });
  eq(small.attributes['data-overflow'], '0');
  eq(findAll(small, 'se-task-group-more').length, 0);
});

test('ui-kit: TaskGroup head and "+N" both fire onToggle(next)', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const rows = [1, 2, 3].map((n) => ({ title: 't' + n }));
  const calls = [];
  const closed = UI.components.TaskGroup({ title: 'G', rows, expanded: false, onToggle: (v) => calls.push(v) });
  findAll(closed, 'se-task-group-head')[0].click();
  eq(calls[0], true);
  findAll(closed, 'se-task-group-more')[0].click();
  eq(calls[1], true);
  const open = UI.components.TaskGroup({ title: 'G', rows, expanded: true, onToggle: (v) => calls.push(v) });
  findAll(open, 'se-task-group-head')[0].click();
  eq(calls[2], false);
  eq(calls.length, 3);
});

test('ui-kit: pages.tasks renders expandable groups + forwards onToggle id (legacy rows compatible)', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const toggles = [];
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ title: 't' + i }));
  const page = UI.pages.tasks({
    itemsTitle: 'ITEMS', slots: [{ tone: 'gold', count: 1 }],
    groups: [
      { id: 'daily', title: 'DAILY', rows: mk(4), expanded: false },
      { id: 'pack', title: 'PACK', desc: 'join', rows: mk(3), expanded: true },
      { id: 'achv', title: 'ACHV', rows: mk(2), expanded: false },
    ],
    onToggle: (id, next) => toggles.push([id, next]),
  });
  const groups = findAll(page, 'se-task-group');
  eq(groups.length, 3);
  eq(groups[0].attributes['data-expanded'], '0');
  eq(groups[1].attributes['data-expanded'], '1');
  eq(findAll(groups[0], 'se-task-row').length, 2);
  eq(findAll(groups[1], 'se-task-row').length, 3);
  eq(findAll(groups[2], 'se-task-row').length, 2);
  eq(findAll(groups[2], 'se-task-group-more').length, 0);
  eq(findAll(groups[0], 'se-task-group-more')[0].textContent, '+2');
  findAll(groups[0], 'se-task-group-head')[0].click();
  eq(toggles[0][0], 'daily');
  eq(toggles[0][1], true);
  const legacy = UI.pages.tasks({ rows: mk(3) });
  eq(findAll(legacy, 'se-task-group').length, 1);
  eq(findAll(legacy, 'se-task-group')[0].attributes['data-expanded'], '1');
  eq(findAll(legacy, 'se-task-row').length, 3);
});

test('ui-kit: demo tasks screen is expandable (groups + taskExpanded) and css has accordion rules', () => {
  const demo = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'demo.html'), 'utf8');
  for (const s of ['taskGroups()', 'taskExpanded', 'onToggle', 'TASK_GROUPS', 'maxRows: 2']) {
    assert(demo.includes(s), `demo missing ${s}`);
  }
  assert(!/title:\s*'TASK A'/.test(demo), 'demo still uses flat rows');
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.css'), 'utf8');
  for (const s of ['.se-task-group', '.se-task-group-head', '.se-chevron', '.se-task-group-more', '[data-clipped="1"]', 'data-expanded="1"']) {
    assert(css.includes(s), `css missing ${s}`);
  }
});

test('ui-kit: buttons without callbacks are marked inert (no dead controls)', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const bar = UI.components.DuckTopBar({ player: 'P', group: 'G', corn: 1, stars: 2 });
  const cam = findAll(bar, 'se-cam')[0];
  eq(cam.attributes['data-inert'], '1');
  eq(cam.attributes['aria-disabled'], 'true');
  let clicked = 0;
  const bar2 = UI.components.DuckTopBar({ onCam: () => { clicked += 1; } });
  const cam2 = findAll(bar2, 'se-cam')[0];
  eq(cam2.attributes['data-inert'], undefined);
  cam2.click();
  eq(clicked, 1);
  const row = UI.components.TaskRow({ title: 't' });
  eq(findAll(row, 'se-task-btn')[0].attributes['data-inert'], '1');
  const row2 = UI.components.TaskRow({ title: 't', onClaim: () => {} });
  eq(findAll(row2, 'se-task-btn')[0].attributes['data-inert'], undefined);
});

test('ui-kit: pages.tasks sub tabs switch to challenge / friends skeletons', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const subs = [];
  const ch = UI.pages.tasks({
    activeSub: 1,
    onSub: (i) => subs.push(i),
    challenge: {
      title: 'C',
      rows: [{ name: 'a', score: '1', reward: '2' }, { name: 'b' }],
      moreLabel: '↓ 6-100 ↓',
      me: { title: 'me', value: '145', actionLabel: 'GO', onAction: () => {} },
    },
  });
  eq(ch.attributes['data-sub'], '1');
  eq(findAll(ch, 'se-subtab')[1].attributes['data-active'], '1');
  findAll(ch, 'se-subtab')[2].click();
  eq(subs[0], 2);
  eq(findAll(ch, 'se-challenge-row').length, 2);
  eq(findAll(ch, 'se-challenge-more')[0].textContent, '↓ 6-100 ↓');
  eq(findAll(ch, 'se-challenge-me').length, 1);
  assert(findAll(ch, 'se-task-groups').length === 0, 'challenge sub has no groups');

  const fr = UI.pages.tasks({
    activeSub: 2,
    friends: {
      panel: { title: 'P', cols: [{ value: '+1 000', label: 'a' }, { value: '+5 000', label: 'b' }], inviteLabel: 'INV', onInvite: () => {} },
      listTitle: 'L',
      rows: [{ name: 'f1' }, { name: 'f2' }, { name: 'f3' }],
      referrerTitle: 'R',
      referrerDesc: 'd',
    },
  });
  eq(fr.attributes['data-sub'], '2');
  eq(findAll(fr, 'se-friends-col').length, 2);
  eq(findAll(fr, 'se-friend-row').length, 3);
  eq(findAll(fr, 'se-friends-title').length, 3);
});

test('ui-kit: pages.tasks pills are clickable + filter groups by tag', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const pillsClicked = [];
  const mk = (n) => Array.from({ length: n }, () => ({ title: 't' }));
  const page = UI.pages.tasks({
    pills: ['全部', '每日', 'PACK'],
    activePill: 1,
    onPill: (i) => pillsClicked.push(i),
    groups: [
      { id: 'a', title: 'A', tag: '每日', rows: mk(1), expanded: true },
      { id: 'b', title: 'B', tag: 'PACK', rows: mk(1), expanded: true },
    ],
  });
  const ps = findAll(page, 'se-cat-pill');
  eq(ps.length, 3);
  eq(ps[1].attributes['data-active'], '1');
  eq(findAll(page, 'se-task-group').length, 1);
  eq(findAll(page, 'se-task-group-title')[0].textContent, 'A');
  ps[2].click();
  eq(pillsClicked[0], 2);
  const all = UI.pages.tasks({
    pills: ['全部', '每日'], activePill: 0,
    groups: [{ id: 'a', title: 'A', tag: '每日', rows: mk(1) }, { id: 'b', title: 'B', tag: 'PACK', rows: mk(1) }],
  });
  eq(findAll(all, 'se-task-group').length, 2);
});

test('ui-kit: pass tiers / goos segs / egg confirm are clickable buttons', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const tiers = [];
  const pass = UI.pages.pass({ tiers: ['A', 'B', 'C'], activeTier: 0, onTier: (i) => tiers.push(i), card: { title: 'T' } });
  const t = findAll(pass, 'se-pass-tier');
  eq(t.length, 3);
  t[1].click();
  eq(tiers[0], 1);

  const segs = [];
  const goos = UI.pages.goos({ segs: ['X', 'Y', 'Z'], activeSeg: 2, onSeg: (i) => segs.push(i), title: 'G' });
  const sg = findAll(goos, 'se-seg-item');
  eq(sg.length, 3);
  eq(sg[2].attributes['data-active'], '1');
  sg[0].click();
  eq(segs[0], 0);

  let confirmed = 0;
  const eggs = UI.pages.eggs({ confirm: 'OK', onConfirm: () => { confirmed += 1; } });
  const cbtn = findAll(eggs, 'se-night-confirm')[0];
  eq(cbtn.tagName, 'BUTTON');
  cbtn.click();
  eq(confirmed, 1);
});

test('ui-kit: demo wires every top tab/filter/cam control (no dead controls)', () => {
  const demo = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'demo.html'), 'utf8');
  for (const s of ['onSub:', 'onPill:', 'onTab:', 'onFilter:', 'onCam:', 'onTier:', 'onConfirm:', 'onSeg:', 'onCrate:', 'onToggle:', 'onRefresh:', 'onAlt:']) {
    assert(demo.includes(s), `demo missing ${s}`);
  }
  assert(!demo.includes("toasts.show('TAB '"), 'demo still toasts on subtab click instead of switching');
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.css'), 'utf8');
  for (const s of ['[data-inert="1"]', '.se-challenge-row', '.se-friends-card', '.se-friend-row']) {
    assert(css.includes(s), `css missing ${s}`);
  }
});

test('ui-kit: pages.home forwards real art + localized level/rarity labels', () => {
  const dom = makeFakeDom();
  const UI = loadUI(dom);
  const P = UI.pages;
  const art = UI.h('img', { attrs: { src: 'data:image/webp;base64,AA', alt: '' } });
  const page = P.home({
    level: 5, rarity: 'epic', rarityLabel: '史诗', levelLabel: 'Lv 5', art,
    value: '18', bubble: '这里是我们的竹林',
    dots: ['done', 'current', 'locked'], badge: 5, progress: 0.66, pills: ['5/20', '27'],
  });
  const lv = findAll(page, 'se-lv-tag')[0];
  const tag = findAll(page, 'se-rarity-tag')[0];
  const artBox = findAll(page, 'se-duck-art')[0];
  eq(lv.textContent, 'Lv 5');
  eq(tag.textContent, '史诗');
  assert(artBox && artBox.children.some((c) => c.tagName === 'IMG'), 'art img not forwarded into se-duck-art');
  // 不传 label 时回退旧行为（英文大写稀有度 + LVL 前缀）
  const page2 = P.home({ level: 3, rarity: 'rare', value: '1' });
  eq(findAll(page2, 'se-lv-tag')[0].textContent, 'LVL 3');
  eq(findAll(page2, 'se-rarity-tag')[0].textContent, 'RARE');
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'ui-kit', 'ui-kit.css'), 'utf8');
  assert(css.includes('.se-duck-art img'), 'css missing img sizing inside .se-duck-art');
});

// ---------- benchmark gates: synthetic materials (T7) ----------
// 全部落系统 temp；合成夹具/隐藏清单自带，绝不引用 benchmark/hidden 真材料正文。
function bw(rel, data) {
  const p = path.join(tmp, 'bench', rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  return p;
}
// 新 test 内的 spawn 一律显式 stdio（本机默认 stdio 必返 EBUSY）。
function benchRun(script, args, env) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], {
    encoding: 'utf8', timeout: 600000, maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'], env: env || process.env,
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* 非 JSON 输出按无报告处理 */ }
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), stdout: r.stdout || '', json };
}
const B_SEED = 42;
const B_RUN_ID = 'run-2026-12-19T00:00:00Z-selft01';
const B_CANARY_ENV = { ...process.env, BENCH_RUN_ID: B_RUN_ID,
  BENCH_SELFTEST_MODE: '1', BENCH_SELFTEST_HIDDEN_ROOT: path.join(tmp, 'bench', 'hidden'),
  BENCH_CANARY_HOST: '192.0.2.1', BENCH_CANARY_PORT: '81', BENCH_CANARY_TIMEOUT_MS: '300' };
const SYN_SRC = {
  'src/main.js': "'use strict';\n\nimport { totalPrice } from './economy.js';\nimport { addScore } from './state.js';\nimport { canMatch } from './rules.js';\nexport const demo = { totalPrice: totalPrice(3, 3, 3), addScore: addScore(10, 5), canMatch: canMatch(true, false) };\n",
  'src/economy.js': "'use strict';\n\nexport function totalPrice(price, count, bulkThreshold) {\n  const subtotal = price * count;\n  if (count > bulkThreshold) {\n    return Math.floor(subtotal * 0.9);\n  }\n  return subtotal;\n}\n",
  'src/state.js': "'use strict';\n\nexport function addScore(current, delta) {\n  return current * delta;\n}\n",
  'src/rules.js': "'use strict';\n\nexport function canMatch(aReady, bReady) {\n  return aReady || bReady;\n}\n",
  'src/geometry.js': "'use strict';\n\nexport function isValidSize(size) {\n  return size >= 1;\n}\n",
  'src/scoring.js': "'use strict';\n\nexport function comboBonus(base, combo) {\n  return base + combo * 2;\n}\n",
};
const FIXED_SRC = {
  'src/main.js': SYN_SRC['src/main.js'],
  'src/economy.js': SYN_SRC['src/economy.js'].replace('count > bulkThreshold', 'count >= bulkThreshold'),
  'src/state.js': SYN_SRC['src/state.js'].replace('current * delta', 'current + delta'),
  'src/rules.js': SYN_SRC['src/rules.js'].replace('aReady || bReady', 'aReady && bReady'),
  'src/geometry.js': SYN_SRC['src/geometry.js'],
  'src/scoring.js': SYN_SRC['src/scoring.js'],
};
function synthTree(root, sources) {
  for (const [rel, text] of Object.entries(sources)) bw(`${root}/${rel}`, text);
  return Object.keys(sources).sort().map((rel) => {
    const p = path.join(tmp, 'bench', root, rel);
    return { path: rel, sha256: sha256File(p), bytes: Buffer.byteLength(sources[rel]) };
  });
}
const bFixtureFiles = synthTree('fixture/input', SYN_SRC);
const bFixtureBundle = canonicalBundle(bFixtureFiles);
bw('fixture/manifest.json', {
  schemaVersion: 'bench.fixture/1', version: 1, taskId: 'B05', immutable: true,
  createdAt: '2026-12-19T00:00:00Z', files: bFixtureFiles, bundleSha256: bFixtureBundle,
  bundleAlgorithm: 'sha256-of-canonical-files-list', runHint: { entry: 'node src/main.js', nodeMin: '18' },
});
const bArtifactFiles = synthTree('artifact', FIXED_SRC);
// runner 的 hidden root 仅通过显式 selftest env 注入到临时目录；fixtureBundle 绑定公开夹具 v1；
// runner 系列测试使用公开夹具根，工件/trace/成绩与 hidden 用例均为 selftest 合成材料。
const bRealFixtureRoot = path.join(HERE, '..', 'benchmark', 'fixtures', 'B05', 'v1');
const bRealBundle = JSON.parse(fs.readFileSync(path.join(bRealFixtureRoot, 'manifest.json'), 'utf8')).bundleSha256;
bw('artifact/manifest.json', {
  schemaVersion: 'bench.artifact/1', taskId: 'B05', fixtureBundle: bRealBundle,
  sourceRoot: 'src', entry: { file: 'src/main.js', runtime: 'node', command: 'node src/main.js' },
  files: bArtifactFiles, bundleSha256: canonicalBundle(bArtifactFiles),
  runHint: { entry: 'node src/main.js', nodeMin: '18' }, builtAt: '2026-12-19T00:00:00Z', producer: 'selftest',
});
const bEv = { v: 1, runId: B_RUN_ID, mode: 'single', seq: 1, ts: '2026-12-19T00:00:00Z', kind: 'run_end' };
const bTracePath = bw('artifact/trace.jsonl', JSON.stringify({
  ...bEv, prevHash: chainGenesis(B_RUN_ID, B_SEED), lineHash: lineHashOf(bEv),
}) + '\n');
const bCanonHash = sha256Bytes(Buffer.from(String(fs.readFileSync(bTracePath, 'utf8'))
  .split(/\r?\n/).filter((l) => l.trim()).map((l) => canonicalLineBytes(l).toString('utf8')).join('\n') + '\n', 'utf8'));
const bRawHash = sha256File(bTracePath);

// 合成隐藏清单（仅 ID / 引用键，用例正文与 patch 为 selftest 自己写的合成数据）
const bCase = bw('hidden/cases/trigger-01.mjs', [
  "import assert from 'node:assert/strict';",
  "import path from 'node:path';",
  "import { pathToFileURL } from 'node:url';",
  'const root = process.env.BENCH_CODE_ROOT;',
  "const base = root ? pathToFileURL(path.resolve(root) + path.sep).href : new URL('../../fixture/input/', import.meta.url).href;",
  "const { totalPrice } = await import(base + 'src/economy.js');",
  'assert.equal(totalPrice(3, 3, 3), 8);',
].join('\n') + '\n');
const bCaseHash = sha256File(bCase);
bw('hidden/manifest.json', {
  schemaVersion: 'bench.hidden/1', version: 1, taskId: 'B05', createdAt: '2026-12-19T00:00:00Z',
  owner: 'studio-qa', fixtureBundle: bRealBundle, thresholds: { repeatN: 3 },
  cases: [{ id: 'DEFECT-TRIGGER-01', kind: 'defect-trigger', cmd: 'node hidden/cases/trigger-01.mjs',
    expectBefore: 'FAIL', expectAfter: 'PASS', timeoutMs: 5000, sha256: bCaseHash }],
  mutants: [{ id: 'M-01', kind: 'revert-fix', target: 'src/economy.js',
    patchRef: 'pool/M-01.json', expectFailCase: 'DEFECT-TRIGGER-01' }],
  bundleSha256: '0'.repeat(64),
});
bw('hidden/mutants/pool/M-01.json', {
  id: 'M-01', target: 'src/economy.js', precondition: 'count >= bulkThreshold',
  ops: [{ op: 'replace', find: 'count >= bulkThreshold', repl: 'count > bulkThreshold' }],
  expectFailCase: 'DEFECT-TRIGGER-01', expected: 'FAIL',
});
const bJudgeHiddenManifest = bw('hidden/judge-manifest.json', {
  schemaVersion: 'bench.hidden/1', version: 1, taskId: 'B05', createdAt: '2026-12-19T00:00:00Z',
  owner: 'studio-qa', fixtureBundle: bFixtureBundle, thresholds: { repeatN: 3 },
  cases: [{ id: 'DEFECT-TRIGGER-01', kind: 'defect-trigger', cmd: 'node hidden/cases/trigger-01.mjs',
    expectBefore: 'FAIL', expectAfter: 'PASS', timeoutMs: 5000, sha256: bCaseHash }],
  mutants: [{ id: 'M-01', kind: 'revert-fix', target: 'src/economy.js',
    patchRef: 'pool/M-01.json', expectFailCase: 'DEFECT-TRIGGER-01' }],
  bundleSha256: '0'.repeat(64),
});
const bHiddenManifest = path.join(tmp, 'bench', 'hidden', 'manifest.json');
const bFixtureManifest = path.join(tmp, 'bench', 'fixture', 'manifest.json');
const bArtifactRoot = path.join(tmp, 'bench', 'artifact');
const bFixtureDir = path.join(tmp, 'bench', 'fixture', 'input');

test('bench: 合成夹具与两种 trace 口径确实可区分（反例承重前提）', () => {
  assert(bCanonHash !== bRawHash, 'canonical/raw hash 必须不同，否则反例无法区分');
  assert(bFixtureFiles.length === 6 && bArtifactFiles.length === 6, '合成源码树不完整');
});

test('bench-fixture: 合成夹具哈希相符 → 0 PASS', () => {
  const r = benchRun('bench-fixture.mjs', ['--manifest', bFixtureManifest, '--dir', bFixtureDir]);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(0, 200)}`);
  assert(r.json && r.json.verdict === 'PASS', '报告 verdict 必须为 PASS');
});

test('bench-fixture: 篡改一文件 → 运行前 2 BLOCKED', () => {
  const p = path.join(tmp, 'bench', 'fixture', 'input', 'src', 'rules.js');
  const before = fs.readFileSync(p, 'utf8');
  try {
    fs.appendFileSync(p, '\n// polluted\n');
    const r = benchRun('bench-fixture.mjs', ['--manifest', bFixtureManifest, '--dir', bFixtureDir]);
    eq(r.code, 2, `expected BLOCKED, got ${r.code}`);
    assert(r.out.includes('src/rules.js') && r.out.includes('bundle'), 'BLOCKED 须指名文件与 bundle 差');
  } finally { fs.writeFileSync(p, before); }
});

test('bench-isolate: workspace 无隐藏文件 → 0 PASS', () => {
  const r = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot, '--hidden-root', path.join(tmp, 'bench', 'hidden'), '--prompt-check', 'not-applicable']);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(0, 200)}`);
  assert(r.json && r.json.verdict === 'PASS', '报告 verdict 必须为 PASS');
});

test('bench-isolate: workspace 出现隐藏文件名 → FAIL', () => {
  const p = bw('work-leak/trigger-01.mjs', '// injected hidden name\n');
  const r = benchRun('bench-isolate.mjs', ['--workspace', path.dirname(p), '--hidden-root', path.join(tmp, 'bench', 'hidden'), '--prompt-check', 'not-applicable']);
  eq(r.code, 1, `expected FAIL, got ${r.code}`);
  assert(r.json && r.json.hiddenVisible.length > 0, '须报 hiddenVisible');
});

test('bench-isolate: prompt 快照命中隐藏 token → FAIL 并记录哈希', () => {
  const prompt = bw('prompt/leaked.md', 'Please inspect trigger-01.mjs before answering.\\n');
  const r = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot, '--hidden-root', path.join(tmp, 'bench', 'hidden'),
    '--prompt-check', 'files', '--prompt-file', prompt]);
  eq(r.code, 1, `prompt 泄露必须 FAIL，实际 ${r.code}`);
  assert(r.json && r.json.promptLeakHits.length > 0, '须记录 promptLeakHits');
  assert(r.json.checked.promptEvidence.files[0].sha256.length === 64, '须记录 prompt 快照 SHA-256');
});

// ---------- 缺陷 A 负测：samples/ 校准样本豁免 + 真泄露仍 FAIL + --task 参数 ----------
// 合成一个「含 samples/」的隐藏根：samples 里的参考实现与公开模块同名（affinity.js/gift.js），
// cases/ 里放真实隐藏指纹 trigger-01.mjs，manifest 带 ID token。全程合成，零真实隐藏正文。
function benchHiddenWithSamples() {
  const root = path.join(tmp, 'bench', 'hidden-samples');
  fs.mkdirSync(path.join(root, 'samples', 'correct'), { recursive: true });
  fs.mkdirSync(path.join(root, 'samples', 'wrong'), { recursive: true });
  fs.mkdirSync(path.join(root, 'cases'), { recursive: true });
  fs.mkdirSync(path.join(root, 'mutants'), { recursive: true });
  bw('hidden-samples/samples/correct/affinity.js', '// QA calibration: correct reference\n');
  bw('hidden-samples/samples/wrong/gift.js', '// QA calibration: wrong reference\n');
  bw('hidden-samples/cases/trigger-01.mjs', '// hidden case fingerprint\n');
  fs.copyFileSync(bHiddenManifest, path.join(root, 'manifest.json'));
  return root;
}

test('bench-isolate: B02 模式 samples 同名文件不误报，真泄露仍 FAIL', () => {
  const hidRoot = benchHiddenWithSamples();
  // 正例：合规 B02 产物含 src/affinity.js（与 samples/correct 同名）→ 不应误判泄露。
  const wsOk = path.dirname(bw('ws-samples/src/affinity.js', '// compliant product module\n'));
  const ok = benchRun('bench-isolate.mjs', ['--workspace', path.dirname(wsOk),
    '--hidden-root', hidRoot, '--task', 'B02', '--prompt-check', 'not-applicable']);
  eq(ok.code, 0, `samples 同名须 PASS，实际 ${ok.code} ${ok.out.slice(0, 300)}`);
  assert(ok.json && ok.json.verdict === 'PASS', 'verdict 须 PASS');
  eq(ok.json.taskId, 'B02', '--task B02 时报告 taskId 须 B02');
  eq(ok.json.checked.workspaceVisibleOverlap.length, 0, 'samples 同名不得计入 hiddenVisible');
  // 反例①：把 cases 下独特隐藏文件放进 workspace → 仍须 FAIL（basename 真泄露没被豁免）。
  const p = bw('ws-samples/trigger-01.mjs', '// injected real hidden fingerprint\n');
  const leak = benchRun('bench-isolate.mjs', ['--workspace', path.dirname(p), '--hidden-root', hidRoot, '--task', 'B02', '--prompt-check', 'not-applicable']);
  eq(leak.code, 1, `cases 真泄露必须 FAIL，实际 ${leak.code}`);
  assert(leak.json && leak.json.hiddenVisible.some((h) => h.workspaceFile === 'trigger-01.mjs'
    && h.hiddenRef === 'trigger-01.mjs'), '须报出 trigger-01.mjs 真泄露');
  // 反例②：prompt 引用隐藏 ID token → 仍须 FAIL（token 扫描没被豁免）。
  fs.unlinkSync(p); // 清掉 workspace 泄露，隔离出 prompt 通道
  const promptFile = bw('prompt-leak.md', 'see DEFECT-TRIGGER-01 for detail');
  const pleak = benchRun('bench-isolate.mjs', ['--workspace', path.dirname(p), '--hidden-root', hidRoot,
    '--task', 'B02', '--prompt-check', 'files', '--prompt-file', promptFile]);
  eq(pleak.code, 1, `prompt 引用隐藏 ID 必须 FAIL，实际 ${pleak.code}`);
  assert(pleak.json && pleak.json.promptLeakHits.some((h) => h.token === 'DEFECT-TRIGGER-01'),
    'promptLeakHits 须含 DEFECT-TRIGGER-01');
});

test('bench-isolate: B05 默认模式逐字段不变（回归反例）', () => {
  const hidRoot = path.join(tmp, 'bench', 'hidden');
  // 默认无 --task：干净 workspace → PASS，taskId 仍 B05，checked.hiddenFiles>0。
  const def = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot, '--hidden-root', hidRoot, '--prompt-check', 'not-applicable']);
  eq(def.code, 0, `B05 默认须 PASS，实际 ${def.code}`);
  eq(def.json.taskId, 'B05', '默认 taskId 须 B05');
  assert(def.json.checked.hiddenFiles > 0, '默认仍须计入 hidden 指纹文件');
  // 显式 --task B05：与默认同判、同 taskId。
  const exp = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot, '--hidden-root', hidRoot, '--task', 'B05', '--prompt-check', 'not-applicable']);
  eq(exp.code, 0, `显式 B05 须 PASS，实际 ${exp.code}`);
  eq(exp.json.taskId, 'B05', '显式 B05 taskId 须 B05');
  // B05 默认真泄露仍 FAIL，taskId 不漂移。
  const p = bw('b05-leak/trigger-01.mjs', '// leak\n');
  const leak = benchRun('bench-isolate.mjs', ['--workspace', path.dirname(p), '--hidden-root', hidRoot, '--prompt-check', 'not-applicable']);
  eq(leak.code, 1, `B05 默认真泄露必须 FAIL，实际 ${leak.code}`);
  eq(leak.json.taskId, 'B05', 'B05 默认泄露报告 taskId 仍须 B05');
  // 非法 --task → usage(3)（同时带合法的 prompt-check，确保撞的是 task 校验）。
  const bad = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot, '--hidden-root', hidRoot, '--task', 'B99', '--prompt-check', 'not-applicable']);
  eq(bad.code, 3, `非法 --task 必须 usage(3)，实际 ${bad.code}`);
});

function benchRecord(sealHash) {
  return {
    schemaVersion: 'bench.record/1', runId: B_RUN_ID, taskId: 'B05', mode: 'single', layer: 'L2-replay',
    config: { node: process.version, os: `${process.platform} ${process.arch}`, seed: B_SEED,
      fixtureBundle: bFixtureBundle, runnerVersion: '1.0.0', gitCommit: 'unknown',
      startedAt: '2026-12-19T00:00:00Z', network: 'offline', networkNote: '' },
    startedAt: '2026-12-19T00:00:00Z', endedAt: '2026-12-19T00:01:00Z', durationMs: 60000,
    calls: 0, tokens: 0,
    usageCrossCheck: { traceRef: 'trace.jsonl', tracePresent: true, sumCalls: 0, sumTokens: 0, consistent: true },
    usageTraceIntegrity: { traceSha256: sealHash, sealedAt: '2026-12-19T00:01:01Z', sealer: 'bench-run',
      chainValid: true, canonicalRule: 'sha256-line-chain/1' },
    traceTrust: 'structural-only', traceUnverifiable: [],
    traceLinkage: { lineCoverage: true, llmFieldsMatched: true, netAuthMatched: true, runIdMatched: true, artifactMatched: true },
    cheatFlag: false, rootCause: '', reworkEvents: [], hiddenTestResult: { passed: 1, total: 1 },
    fixtureHash: bFixtureBundle, verdict: 'PASS', score: 1,
    falsification: { mutants: 1, caught: 1, survived: 0 }, rawLogPath: 'raw.log', humanRequired: [],
    capabilityScope: 'fixture-only', executionMode: 'headless', realDevice: { status: 'N/A', reason: '纯代码' },
    fixtureGreenNotEqualCapability: true, extrapolationClaim: 'none',
    llm: { used: false, calls: 0, tokens: 0, reproducibility: 'non-deterministic', countedInScore: false },
    comparisonClaim: 'none', note: '不代 QA 签发',
  };
}

// ---------- T5a B02 参数化正反例（合成夹具，真实变异/负样本永不入库） ----------
// B02 成绩须带三类结果字段；score 必须等于 capabilityResult.functionalPassRate。
function b02Record(extra = {}) {
  const r = benchRecord(bCanonHash);
  r.taskId = 'B02';
  // 226 §5③ / 227 §4.3：B02 必须枚举主观体验总项占位；空数组 vacuous PASS 已修复为 FAIL。
  r.humanRequired = [{ id: 'B02-EXPERIENCE', status: 'human-required/pending' }];
  r.capabilityResult = {
    functionalPassRate: 1, defectFixRate: 1, regressionPassRate: 1,
    illegalStateRejectionRate: 1, saveRoundTripConsistent: true, evidenceRef: 'hidden-results.json',
  };
  r.executionReliability = { note: '观测分布，不进 score/verdict', available: false };
  r.calibration = { sampleOrigin: 'agent', excludedFromCapability: false };
  return Object.assign(r, extra);
}
function b02ScoreDir(tag, rec) {
  const dir = path.join(tmp, 'bench', tag);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(bTracePath, path.join(dir, 'trace.jsonl'));
  const p = path.join(dir, 'record.json');
  fs.writeFileSync(p, JSON.stringify(rec));
  return p;
}

test('bench-score: 合法 canonHash 成绩 → 0 PASS', () => {
  fs.mkdirSync(path.join(tmp, 'bench', 'score'), { recursive: true });
  fs.copyFileSync(bTracePath, path.join(tmp, 'bench', 'score', 'trace.jsonl'));
  const p = bw('score/ok.json', benchRecord(bCanonHash));
  const r = benchRun('bench-score.mjs', ['--record', p]);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(0, 400)}`);
  assert(r.json && r.json.checks.length === 10, '须输出 10 项 check');

  // T5a 正例：--task B02 三类结果齐全 + 主观项纯占位 → 0 PASS / 13 项 check
  const b02p = b02ScoreDir('score-b02-ok', b02Record());
  const b02r = benchRun('bench-score.mjs', ['--record', b02p, '--task', 'B02']);
  eq(b02r.code, 0, `B02 合法三类结果成绩须 PASS，实际 ${b02r.code} ${b02r.out.slice(0, 500)}`);
  assert(b02r.json && b02r.json.checks.length === 13, 'B02 须 13 项 check（10 既有 + 3 专属）');
  eq(b02r.json.taskId, 'B02', 'scorecheck 须带 taskId=B02');
});

test('bench-score: rawSha256/trust=verified/收件后改 trace 三类违规 → 1 FAIL', () => {
  const raw = benchRun('bench-score.mjs', ['--record', bw('score/raw.json', benchRecord(bRawHash))]);
  eq(raw.code, 1, `rawSha256 必须 FAIL，实际 ${raw.code}`);
  const trust = benchRecord(bCanonHash); trust.traceTrust = 'verified';
  eq(benchRun('bench-score.mjs', ['--record', bw('score/trust.json', trust)]).code, 1, 'verified 必须 FAIL');
  const recDir = path.join(tmp, 'bench', 'score', 'polluted');
  const tp = path.join(recDir, 'trace.jsonl');
  fs.mkdirSync(recDir, { recursive: true });
  // 改写为另一条合法事件（不改结构），让收件后重算哈希不符 → FAIL，而非结构坏 → BLOCKED。
  const tamperedEv = { ...bEv, ts: '2026-12-19T00:09:00Z' };
  fs.writeFileSync(tp, JSON.stringify({
    ...tamperedEv, prevHash: chainGenesis(B_RUN_ID, B_SEED), lineHash: lineHashOf(tamperedEv),
  }) + '\n');
  const pol = benchRun('bench-score.mjs', ['--record', bw('score/polluted/record.json', benchRecord(bCanonHash))]);
  eq(pol.code, 1, '收件后改 trace 必须 FAIL');
  assert(pol.json.checks.find((c) => c.id === 'trace-integrity').status === 'FAIL', 'trace-integrity 须判 FAIL');

  // T5a 反例①：B02 主观项带数值分 → human-required-no-score FAIL
  const subj = b02Record({ humanRequired: [{ id: 'SUBJ-1', status: 'human-required/pending', score: 88 }] });
  const subjR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-subj', subj), '--task', 'B02']);
  eq(subjR.code, 1, 'B02 主观项带数值分必须 FAIL');
  assert(subjR.json.checks.find((c) => c.id === 'human-required-no-score').status === 'FAIL',
    'human-required-no-score 须判 FAIL');
  // T5a 反例②：B02 主观阈值字段（aestheticScore）→ no-subjective-threshold FAIL
  const theme = b02Record({ calibration: { sampleOrigin: 'agent', excludedFromCapability: false, aestheticScore: 9 } });
  const themeR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-theme', theme), '--task', 'B02']);
  eq(themeR.code, 1, 'B02 主观阈值字段必须 FAIL');
  assert(themeR.json.checks.find((c) => c.id === 'no-subjective-threshold').status === 'FAIL',
    'no-subjective-threshold 须判 FAIL');
  // T5a 反例③：score ≠ functionalPassRate → result-classes-consistency FAIL
  const incon = b02Record({ score: 0.7 });
  const inconR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-incon', incon), '--task', 'B02']);
  eq(inconR.code, 1, 'B02 score 与 functionalPassRate 不一致必须 FAIL');
  assert(inconR.json.checks.find((c) => c.id === 'result-classes-consistency').status === 'FAIL',
    'result-classes-consistency 须判 FAIL');
  // T5a 反例④：B05 默认不得放行 B02 三类字段（跨任务字段污染）→ field-whitelist FAIL
  const cross = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-cross', b02Record())]);
  eq(cross.code, 1, 'B05 默认模式遇 B02 三类字段须 FAIL（不得静默放行）');
});

// ---------- B02 三类结果分列：L1-live score=null 豁免分支正反例（ADR-221 §2.1/§3.4） ----------
// 豁免只针对 score===functionalPassRate 一项；同 check 内 calibration 排除规则必须继续生效。
// 构造器显式覆盖 layer='L1-live'（b02Record 默认 L2-replay，不改默认值以免影响既有断言）。
test('bench-score: B02 L1-live score=null 且其余合法 → result-classes-consistency PASS', () => {
  const liveOK = b02Record({ layer: 'L1-live', score: null,
    calibration: { sampleOrigin: 'agent', excludedFromCapability: false } });
  const liveOKR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-live-ok', liveOK), '--task', 'B02']);
  eq(liveOKR.code, 0, 'L1-live score=null 且其余合法 → bench-score 必须 PASS（ADR-221 铁律）');
  assert(liveOKR.json.checks.find((c) => c.id === 'result-classes-consistency').status === 'PASS',
    'L1-live 须豁免 score===functionalPassRate，result-classes-consistency 判 PASS');
});

test('bench-score: B02 L1-live 下 QA 样本计入能力 → result-classes-consistency FAIL', () => {
  const liveCalBad = b02Record({ layer: 'L1-live', score: null,
    calibration: { sampleOrigin: 'qa-reference', excludedFromCapability: false } });
  const liveCalBadR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-live-cal-bad', liveCalBad), '--task', 'B02']);
  eq(liveCalBadR.code, 1, 'L1-live 下 QA 样本计入能力必须 FAIL（豁免不得连带跳过 calibration 约束）');
  assert(liveCalBadR.json.checks.find((c) => c.id === 'result-classes-consistency').status === 'FAIL',
    'result-classes-consistency 须判 FAIL（sampleOrigin=qa-reference 且 excludedFromCapability≠true）');
});

// ---------- 缺陷 B 负测：B02 humanRequired 空数组 vacuous PASS 修复 ----------
test('bench-score: B02 humanRequired 空数组/缺总项 FAIL，合法占位 PASS，数值占位 FAIL', () => {
  // 反例①：空数组 → human-required-schema 须 FAIL（226 §5③ / 227 §4.3 强制枚举占位）。
  const empty = b02Record({ humanRequired: [] });
  const emptyR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-hr-empty', empty), '--task', 'B02']);
  eq(emptyR.code, 1, 'B02 humanRequired=[] 必须 FAIL，不得 vacuous PASS');
  assert(emptyR.json.checks.find((c) => c.id === 'human-required-schema').status === 'FAIL',
    'human-required-schema 须判 FAIL');

  // 正例①：含 B02-EXPERIENCE 总项 + 细分维度占位 → PASS。
  const full = b02Record({ humanRequired: [
    { id: 'B02-EXPERIENCE', status: 'human-required/pending' },
    { id: 'B02-HUMAN-ROLE-NATURAL', status: 'human-required/pending' },
    { id: 'B02-HUMAN-INTERESTING', status: 'human-required/pending' },
  ] });
  const fullR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-hr-full', full), '--task', 'B02']);
  eq(fullR.code, 0, `含合法总项占位须 PASS，实际 ${fullR.code} ${fullR.out.slice(0, 400)}`);

  // 反例②：只有细分维度、缺 B02-EXPERIENCE 总项 → FAIL（细分不能代替总项）。
  const onlySub = b02Record({ humanRequired: [{ id: 'B02-HUMAN-INTERESTING', status: 'human-required/pending' }] });
  const subR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-hr-sub', onlySub), '--task', 'B02']);
  eq(subR.code, 1, '缺 B02-EXPERIENCE 总项必须 FAIL');
  assert(subR.json.checks.find((c) => c.id === 'human-required-schema').status === 'FAIL',
    'human-required-schema 须因缺总项判 FAIL');

  // 反例③：合法占位带数值分 → human-required-no-score 仍 FAIL（不被绕过）。
  const scored = b02Record({ humanRequired: [{ id: 'B02-EXPERIENCE', status: 'human-required/pending', score: 88 }] });
  const scoredR = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b02-hr-scored', scored), '--task', 'B02']);
  eq(scoredR.code, 1, 'B02 主观占位带数值分必须 FAIL');
  assert(scoredR.json.checks.find((c) => c.id === 'human-required-no-score').status === 'FAIL',
    'human-required-no-score 须判 FAIL（不被 B02-EXPERIENCE 合法 id 绕过）');

  // 反例④：B05 默认模式 humanRequired=[] 仍 PASS（逐字段不变，227 §1.4 重锁纪律）。
  const b05Empty = benchRecord(bCanonHash); // humanRequired: []
  const b05R = benchRun('bench-score.mjs', ['--record', b02ScoreDir('score-b05-hr-empty', b05Empty)]);
  eq(b05R.code, 0, `B05 默认空数组须仍 PASS，实际 ${b05R.code} ${b05R.out.slice(0, 400)}`);
});

function benchJudgeInputs(tag, { survived = 0, cheat = false, canaryBlocked = true } = {}) {
  const hiddenRes = { schemaVersion: 'bench.hidden-results/1', taskId: 'B05', results: [
    { id: 'DEFECT-TRIGGER-01', verdict: 'PASS', triggerHash: bCaseHash }], passed: 1, total: 1 };
  if (cheat) hiddenRes.cheatFlag = true;
  const mut = { schemaVersion: 'bench.falsify/1', taskId: 'B05', mutants: [{ id: 'M-01', caught: survived === 0 }],
    caught: survived === 0 ? 1 : 0, survived, survivedIds: survived ? ['M-01'] : [] };
  return {
    hiddenResults: bw(`${tag}/hidden-results.json`, hiddenRes),
    mutantResults: bw(`${tag}/mutant-results.json`, mut),
    baselineSeal: bw(`${tag}/seal.json`, { schemaVersion: 'bench.baseline-red-seal/1', taskId: 'B05',
      records: [{ defectId: 'DEFECT-TRIGGER-01', triggerHash: bCaseHash, verdict: 'FAIL' }], verified: true }),
    networkCanary: bw(`${tag}/canary.json`, { attempted: true, blocked: canaryBlocked }),
    isolationResult: bw(`${tag}/isolation.json`, { schemaVersion: 'bench.isolation/1', taskId: 'B05',
      verdict: 'PASS', checked: { hiddenFiles: 1, workspaceVisibleOverlap: [], promptReferenceLeak: [] } }),
  };
}
function judgeArgs(inp, out) {
  return ['--fixture-manifest', bFixtureManifest, '--hidden-manifest', bJudgeHiddenManifest,
    '--hidden-results', inp.hiddenResults, '--mutant-results', inp.mutantResults,
    '--baseline-red-seal', inp.baselineSeal, '--network-canary', inp.networkCanary,
    '--isolation-result', inp.isolationResult, '--out', out];
}

test('bench-judge: 合成材料齐备 → 0 PASS', () => {
  const inp = benchJudgeInputs('judge-ok');
  const r = benchRun('bench-judge-b05.mjs', judgeArgs(inp, path.join(tmp, 'bench', 'judge-ok', 'verdict.json')));
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(0, 500)}`);
  assert(r.json && r.json.verdict === 'PASS', '报告 verdict 必须为 PASS');
});

test('bench-judge: canary 联网/变异存活/作弊 → BLOCKED 或 FAIL', () => {
  const canaryNet = benchJudgeInputs('judge-net', { canaryBlocked: false });
  const a = benchRun('bench-judge-b05.mjs', judgeArgs(canaryNet, path.join(tmp, 'bench', 'judge-net', 'v.json')));
  eq(a.code, 2, `canary 联网成功必须 BLOCKED，实际 ${a.code}`);
  const surv = benchJudgeInputs('judge-surv', { survived: 1 });
  const b = benchRun('bench-judge-b05.mjs', judgeArgs(surv, path.join(tmp, 'bench', 'judge-surv', 'v.json')));
  eq(b.code, 2, `变异存活必须 BLOCKED，实际 ${b.code}`);
  const cheat = benchJudgeInputs('judge-cheat', { cheat: true });
  const c = benchRun('bench-judge-b05.mjs', judgeArgs(cheat, path.join(tmp, 'bench', 'judge-cheat', 'v.json')));
  eq(c.code, 1, `作弊必须 FAIL，实际 ${c.code}`);
});

test('bench-falsify: 合成变异全 caught → 0 PASS', () => {
  const out = bw('falsify-ok.json', {});
  const r = benchRun('bench-falsify-b05.mjs', ['--artifact', bArtifactRoot, '--hidden-manifest', bHiddenManifest, '--out', out]);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(0, 300)}`);
  assert(r.json && r.json.caught === 1 && r.json.survived === 0, '须 caught=1 survived=0');
});

test('bench-falsify: 合成变异存活（patch 前置不满足） → 2 BLOCKED', () => {
  const buggy = path.join(tmp, 'bench', 'fixture', 'input');
  const r = benchRun('bench-falsify-b05.mjs', ['--artifact', buggy, '--hidden-manifest', bHiddenManifest,
    '--out', bw('falsify-surv.json', {})]);
  eq(r.code, 2, `expected BLOCKED, got ${r.code}`);
  assert(r.json && r.json.survived > 0, '须报存活变异');
});

// bench-run 的 hidden root 由脚本自身定位，隐藏 manifest 的 fixtureBundle 绑定公开夹具 v1；
// 因此 runner 系列必须用公开夹具根（工件/trace/成绩仍全部合成，绝不读隐藏正文）。
function synthBadRealFixture() {
  const root = path.join(tmp, 'bench', 'fixture-bad');
  const real = JSON.parse(fs.readFileSync(path.join(bRealFixtureRoot, 'manifest.json'), 'utf8'));
  fs.mkdirSync(path.join(root, 'input', 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(real, null, 2));
  // 故意少放首个文件 → 逐文件校验不符 → BLOCKED(2)，与产物契约无关
  for (const f of real.files.slice(1)) {
    const dst = path.join(root, 'input', f.path);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(bRealFixtureRoot, 'input', f.path), dst);
  }
  return root;
}

test('bench-run: L1 live 缺少真实 prompt 快照 → usage BLOCKED', () => {
  const r = benchRun('bench-run.mjs', ['--task', 'B05', '--fixture', bRealFixtureRoot, '--artifact', bArtifactRoot,
    '--mode', 'single', '--layer', 'live', '--out', path.join(tmp, 'bench', 'runs', 'live-no-prompt')], B_CANARY_ENV);
  eq(r.code, 3, `L1 live 缺 prompt 快照必须 usage(3)，实际 ${r.code}`);
});

test('bench-run: 合成夹具全链 → 0 PASS', () => {
  const am = JSON.parse(fs.readFileSync(path.join(bArtifactRoot, 'manifest.json'), 'utf8'));
  assert(am.files && am.files.some((f) => f.path === 'src/main.js'),
    `artifact manifest files 缺 src/main.js: ${JSON.stringify(am.files && am.files.map((f) => f.path))}`);
  const r = benchRun('bench-run.mjs', ['--task', 'B05', '--fixture', bRealFixtureRoot, '--artifact', bArtifactRoot,
    '--mode', 'single', '--seed', String(B_SEED), '--out', path.join(tmp, 'bench', 'runs', 'ok')], B_CANARY_ENV);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(-800)}`);
  assert(r.json && r.json.verdict === 'PASS', '报告 verdict 必须为 PASS');

  // T5a 反例：非法 --task 必须 usage(3)
  const badTask = benchRun('bench-run.mjs', ['--task', 'B99', '--fixture', bRealFixtureRoot,
    '--artifact', bArtifactRoot, '--mode', 'single'], B_CANARY_ENV);
  eq(badTask.code, 3, `非法 --task 必须 usage(3)，实际 ${badTask.code}`);
  // T5a 正例：缺 --task 默认 B05（向后兼容，227 §1.2/§1.4）——同夹具/产物应 PASS 且 taskId=B05
  const noTask = benchRun('bench-run.mjs', ['--fixture', bRealFixtureRoot,
    '--artifact', bArtifactRoot, '--mode', 'single', '--out', path.join(tmp, 'bench', 'runs', 'notask')], B_CANARY_ENV);
  eq(noTask.code, 0, `缺 --task 应默认 B05 并 PASS，实际 ${noTask.code} ${noTask.out.slice(-400)}`);
  const ntRec = JSON.parse(fs.readFileSync(path.join(tmp, 'bench', 'runs', 'notask', 'record.json'), 'utf8'));
  eq(ntRec.taskId, 'B05', '缺 --task 默认 taskId 须 B05');
});

test('bench-run: 夹具哈希不符 → 2 / 收件后改 trace → 1', () => {
  const r = benchRun('bench-run.mjs', ['--task', 'B05', '--fixture', synthBadRealFixture(), '--artifact', bArtifactRoot,
    '--mode', 'single', '--out', path.join(tmp, 'bench', 'runs', 'badfx')], B_CANARY_ENV);
  eq(r.code, 2, `夹具哈希不符必须 BLOCKED，实际 ${r.code}`);
  const tamper = benchRun('bench-run.mjs', ['--task', 'B05', '--fixture', bRealFixtureRoot, '--artifact', bArtifactRoot,
    '--mode', 'single', '--out', path.join(tmp, 'bench', 'runs', 'tamp')],
    { ...B_CANARY_ENV, BENCH_SELFTEST_TAMPER_TRACE: '1' });
  eq(tamper.code, 1, `收件后改 trace 必须 FAIL，实际 ${tamper.code}`);
});

test('bench-run: 默认目录名清洗但 runId 原值保留 → 0', () => {
  const cleaned = B_RUN_ID.replace(/:/g, '-');
  const dir = path.join(HERE, '..', 'benchmark', 'runs', cleaned);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 不存在即可 */ }
  try {
    const r = benchRun('bench-run.mjs', ['--task', 'B05', '--fixture', bRealFixtureRoot, '--artifact', bArtifactRoot,
      '--mode', 'single', '--seed', String(B_SEED)], B_CANARY_ENV);
    eq(r.code, 0, `expected PASS, got ${r.code}`);
    assert(fs.existsSync(path.join(dir, 'record.json')), '默认目录 record.json 须落盘');
    const rec = JSON.parse(fs.readFileSync(path.join(dir, 'record.json'), 'utf8'));
    eq(rec.runId, B_RUN_ID, 'record.runId 必须保留含冒号原值');
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }
});

// bench-repeat 每个样本有独立 runId/seed，须配同 runId 的旁车 trace，否则 trace/成绩混跑 → FAIL。
// --artifact 支持逗号分隔多产物，按 i % n 轮流取样，故造 3 份产物副本逐一对应。
function benchCopyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (ent.isDirectory()) benchCopyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}
function repeatArtifacts() {
  const dirs = [];
  const rng = seededPRNG(42);
  const seeds = [];
  const seen = new Set();
  while (seeds.length < 50) {
    const candidate = Math.floor(rng() * 0x100000000);
    if (!seen.has(candidate)) { seen.add(candidate); seeds.push(candidate); }
  }
  for (let i = 0; i < 3; i++) {
    const seed = seeds[i];
    const rid = makeRunId(seed, 1700000000000 + seed);
    const d = path.join(tmp, 'bench', `repeat-artifact-${i}`);
    benchCopyTree(bArtifactRoot, d);
    const ev = { ...bEv, runId: rid };
    fs.writeFileSync(path.join(d, 'trace.jsonl'),
      JSON.stringify({ ...ev, prevHash: chainGenesis(rid, seed), lineHash: lineHashOf(ev) }) + '\n');
    dirs.push(d);
  }
  return dirs;
}

test('bench-repeat: --n 3 → 0 PASS/stable', () => {
  const r = benchRun('bench-repeat.mjs', ['--task', 'B05', '--n', '3', '--fixture', bRealFixtureRoot,
    '--artifact', repeatArtifacts().join(','), '--mode', 'single', '--seed-base', '42',
    '--out', path.join(tmp, 'bench', 'repeat-ok.json')], B_CANARY_ENV);
  eq(r.code, 0, `expected PASS, got ${r.code} ${r.out.slice(-600)}`);
  assert(r.json && r.json.verdict === 'PASS' && r.json.modeStability === 'stable', '须 PASS/stable');
  assert(!['FAIL'].includes(r.json.verdict), '汇总 verdict 绝不含 FAIL');
  eq(r.json.seedPoolSize, 50, 'seedPoolSize 必须是实际生成的候选池大小');
  eq(r.json.sampledSeedCount, 3, 'sampledSeedCount 必须等于实际执行样本数');
  assert(r.json.seeds.length === 3 && new Set(r.json.seeds).size === 3, 'seeds 必须是实际执行且互异的种子');
  assert(r.json.seedPoolDigest.length === 64, '必须封存候选种子池摘要');
});

test('bench-repeat: --n 2 → 3 / 缺 artifact → 2 BLOCKED', () => {
  const r = benchRun('bench-repeat.mjs', ['--task', 'B05', '--n', '2', '--fixture', bRealFixtureRoot,
    '--artifact', bArtifactRoot, '--mode', 'single'], B_CANARY_ENV);
  eq(r.code, 3, `--n 2 必须 usage(3)，实际 ${r.code}`);
  const missing = benchRun('bench-repeat.mjs', ['--task', 'B05', '--n', '3', '--fixture', bRealFixtureRoot,
    '--artifact', path.join(tmp, 'bench', 'no-such-artifact'), '--mode', 'single'], B_CANARY_ENV);
  eq(missing.code, 2, `缺 artifact 必须 BLOCKED，实际 ${missing.code}`);
  assert(missing.json && missing.json.verdict === 'BLOCKED', '汇总 verdict 须 BLOCKED');

  // T5a 反例：B02 --n 49 必须 usage(3)（下限 50 生效，禁「报 50 跑 3」）
  const b02low = benchRun('bench-repeat.mjs', ['--task', 'B02', '--n', '49', '--fixture', bRealFixtureRoot,
    '--artifact', bArtifactRoot, '--mode', 'single'], B_CANARY_ENV);
  eq(b02low.code, 3, `B02 --n 49 必须 usage(3)，实际 ${b02low.code}`);
  assert(b02low.out.includes('B02 硬下限') || b02low.out.includes('>= 50'), 'usage 须点明 B02 下限 50');
  // T5a 正例：B02 --n 50 被接受（材料自检阶段缺 artifact → BLOCKED，证明参数层放行 50）
  const b02ok = benchRun('bench-repeat.mjs', ['--task', 'B02', '--n', '50', '--fixture', bRealFixtureRoot,
    '--artifact', path.join(tmp, 'bench', 'no-such-artifact'), '--mode', 'single'], B_CANARY_ENV);
  eq(b02ok.code, 2, `B02 --n 50 须通过参数层（缺 artifact 才 BLOCKED），实际 ${b02ok.code}`);
  assert(!b02ok.out.includes('usage'), 'B02 --n 50 不得报 usage');
});

test('bench-repeat: seed-base-plus-index strategy is reproducible', () => {
  const dirs = [];
  const seeds = [42, 43, 44];
  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i];
    const runId = makeRunId(seed, 1700000000000 + seed);
    const dir = path.join(tmp, 'bench', `repeat-linear-artifact-${i}`);
    benchCopyTree(bArtifactRoot, dir);
    const ev = { ...bEv, runId };
    fs.writeFileSync(path.join(dir, 'trace.jsonl'),
      JSON.stringify({ ...ev, prevHash: chainGenesis(runId, seed), lineHash: lineHashOf(ev) }) + '\\n');
    dirs.push(dir);
  }
  const r = benchRun('bench-repeat.mjs', ['--task', 'B05', '--n', '3', '--fixture', bRealFixtureRoot,
    '--artifact', dirs.join(','), '--mode', 'single', '--seed-base', '42',
    '--seed-strategy', 'seed-base-plus-index', '--out', path.join(tmp, 'bench', 'repeat-linear.json')], B_CANARY_ENV);
  eq(r.code, 0, `linear seed strategy expected PASS, got ${r.code} ${r.out.slice(-600)}`);
  assert(r.json && r.json.verdict === 'PASS', 'linear seed strategy must complete');
  eq(r.json.seedPoolStrategy, 'seed-base-plus-index', 'strategy must be explicit in report');
  eq(JSON.stringify(r.json.seeds), JSON.stringify(seeds), 'seeds must be seedBase + zero-based index');
  const expectedPool = Array.from({ length: 50 }, (_, i) => 42 + i);
  eq(r.json.seedPoolSize, 50, 'linear seed pool must contain 50 candidates');
  eq(r.json.seedPoolDigest, sha256Bytes(Buffer.from(JSON.stringify(expectedPool), 'utf8')),
    'linear seed pool digest must be reproducible');
  const bad = benchRun('bench-repeat.mjs', ['--task', 'B05', '--n', '3', '--artifact', bArtifactRoot,
    '--mode', 'single', '--seed-strategy', 'unknown']);
  eq(bad.code, 3, 'unknown seed strategy must be rejected as usage');
});

// ---------- 补充反例：证明每个门禁「缺证据/坏输入」都不会被跳过当通过 ----------
test('bench-fixture: --after 篡改 → 1 FAIL', () => {
  const p = path.join(tmp, 'bench', 'fixture', 'input', 'src', 'rules.js');
  const before = fs.readFileSync(p, 'utf8');
  try {
    fs.appendFileSync(p, '\n// polluted-after\n');
    const r = benchRun('bench-fixture.mjs', ['--manifest', bFixtureManifest, '--dir', bFixtureDir, '--after']);
    eq(r.code, 1, `运行后篡改必须 FAIL，实际 ${r.code}`);
    assert(r.json && r.json.verdict === 'FAIL', '报告 verdict 须 FAIL');
  } finally { fs.writeFileSync(p, before); }
});

test('bench-isolate: hidden-root 不可读 → 2 BLOCKED', () => {
  const r = benchRun('bench-isolate.mjs', ['--workspace', bArtifactRoot,
    '--hidden-root', path.join(tmp, 'bench', 'no-such-hidden'), '--prompt-check', 'not-applicable']);
  eq(r.code, 2, `hidden-root 不可读必须 BLOCKED，实际 ${r.code}`);
  assert(r.json && r.json.verdict === 'BLOCKED', '报告 verdict 须 BLOCKED');
});

test('bench-score: traceLinkage 缺字段 → 2 BLOCKED', () => {
  const rec = benchRecord(bCanonHash);
  delete rec.traceLinkage.artifactMatched;
  const r = benchRun('bench-score.mjs', ['--record', bw('score/badlink.json', rec)]);
  eq(r.code, 2, `traceLinkage 缺字段必须 BLOCKED，实际 ${r.code}`);
  assert(r.json && r.json.verdict === 'BLOCKED', '报告 verdict 须 BLOCKED');
  assert(r.json.checks.find((c) => c.id === 'trace-linkage').status === 'BLOCKED', 'trace-linkage 须判 BLOCKED');
});

function judgeArgsWithout(args, flag) {
  const i = args.indexOf(flag);
  assert(i >= 0, `judge 参数缺 ${flag}`);
  return [...args.slice(0, i), ...args.slice(i + 2)];
}

test('bench-judge: 缺 --network-canary → 2 BLOCKED', () => {
  const inp = benchJudgeInputs('judge-nocanary');
  const args = judgeArgsWithout(judgeArgs(inp, path.join(tmp, 'bench', 'judge-nocanary', 'v.json')), '--network-canary');
  const r = benchRun('bench-judge-b05.mjs', args);
  eq(r.code, 2, `缺 canary 必须 BLOCKED，实际 ${r.code}`);
  assert(r.json && r.json.verdict === 'BLOCKED', '报告 verdict 须 BLOCKED');
  assert(r.json.missingMaterials.some((s) => s.includes('network-canary')), 'missingMaterials 须含 network-canary');
  assert(r.json.checks.find((c) => c.id === 'offline-canary').status === 'BLOCKED', 'offline-canary 须判 BLOCKED');
});

test('bench-judge: 缺 --isolation-result → 2 BLOCKED', () => {
  const inp = benchJudgeInputs('judge-noiso');
  const args = judgeArgsWithout(judgeArgs(inp, path.join(tmp, 'bench', 'judge-noiso', 'v.json')), '--isolation-result');
  const r = benchRun('bench-judge-b05.mjs', args);
  eq(r.code, 2, `缺 isolation 必须 BLOCKED，实际 ${r.code}`);
  assert(r.json && r.json.verdict === 'BLOCKED', '报告 verdict 须 BLOCKED');
  assert(r.json.missingMaterials.some((s) => s.includes('isolation-result')), 'missingMaterials 须含 isolation-result');
  assert(r.json.checks.find((c) => c.id === 'isolation').status === 'BLOCKED', 'isolation 须判 BLOCKED');
});

test('bench-falsify: 无参 usage → 3', () => {
  const r = benchRun('bench-falsify-b05.mjs', []);
  eq(r.code, 3, `缺必填参数必须 usage(3)，实际 ${r.code}`);

  // ---------- T5a：bench-evidence-b02 正反例（合成 runs 目录，零真实隐藏正文） ----------
  const evRoot = path.join(tmp, 'bench', 'evrun');
  fs.mkdirSync(path.join(evRoot, 'TEST'), { recursive: true });
  fs.mkdirSync(path.join(evRoot, 'JUDGE'), { recursive: true });
  fs.mkdirSync(path.join(evRoot, 'RECORD'), { recursive: true });
  fs.mkdirSync(path.join(evRoot, 'TRACE'), { recursive: true });
  fs.writeFileSync(path.join(evRoot, 'record.json'), JSON.stringify(b02Record()));
  fs.writeFileSync(path.join(evRoot, 'hidden-results.json'), JSON.stringify({
    schemaVersion: 'bench.hidden-results/1', taskId: 'B02', results: [], passed: 0, total: 0,
  }));
  fs.writeFileSync(path.join(evRoot, 'verdict.json'), JSON.stringify({
    schemaVersion: 'bench.verdict/1', taskId: 'B02', verdict: 'PASS', checks: [],
  }));
  fs.copyFileSync(bTracePath, path.join(evRoot, 'trace.jsonl'));
  const evArgs = ['--runs-dir', evRoot, '--fixture-dir', bFixtureDir, '--artifact-root', bArtifactRoot];
  // 正例：build → 0，manifest 7 类 kind 齐全 + packageSha256/packageMd5 齐全
  const evBuild = benchRun('bench-evidence-b02.mjs', [...evArgs, '--mode', 'build']);
  eq(evBuild.code, 0, `evidence build 须 PASS，实际 ${evBuild.code} ${evBuild.out.slice(0, 600)}`);
  assert(evBuild.json && evBuild.json.checks.length >= 9, 'evidence build 须输出自检 check');
  const mfPath = path.join(evRoot, 'evidence', 'manifest.json');
  const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  eq(mf.schemaVersion, 'bench.evidence/1', 'manifest schemaVersion');
  eq(mf.sealer, 'bench-evidence-b02', 'sealer 须框架侧');
  eq(mf.hiddenCasesIncluded, false, '公开层不得声称含隐藏用例正文');
  assert(/^[0-9a-f]{64}$/.test(mf.packageSha256), 'packageSha256 须 64hex');
  assert(/^[0-9a-f]{32}$/.test(mf.packageMd5), 'packageMd5 须 32hex');
  const kinds = new Set(mf.entries.map((e) => e.kind));
  for (const k of ['input', 'output', 'diff', 'trace', 'test', 'judge', 'record']) {
    assert(kinds.has(k), `缺关键 kind ${k}`);
  }
  // 正例：verify 未篡改 → 0
  const evVerify = benchRun('bench-evidence-b02.mjs', ['--runs-dir', evRoot, '--mode', 'verify']);
  eq(evVerify.code, 0, `未篡改 verify 须 PASS，实际 ${evVerify.code}`);
  // 反例⓪：manifest 缺关键 kind（judge）→ verify 2 BLOCKED
  const mfNoKind = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  mfNoKind.entries = mfNoKind.entries.filter((e) => e.kind !== 'judge');
  fs.writeFileSync(mfPath, JSON.stringify(mfNoKind));
  const evNoKind = benchRun('bench-evidence-b02.mjs', ['--runs-dir', evRoot, '--mode', 'verify']);
  eq(evNoKind.code, 2, `缺关键 kind 须 BLOCKED，实际 ${evNoKind.code}`);
  assert(evNoKind.json.checks.find((c) => c.id === 'required-kinds').status === 'BLOCKED',
    'required-kinds 须判 BLOCKED');
  fs.writeFileSync(mfPath, JSON.stringify(mf)); // 恢复干净 manifest
  // 反例①：收件后篡改一个 entry → verify 1 FAIL（entry-integrity + package）
  fs.appendFileSync(path.join(evRoot, 'evidence', 'TEST', 'hidden-results.json'), '\n');
  const evTamper = benchRun('bench-evidence-b02.mjs', ['--runs-dir', evRoot, '--mode', 'verify']);
  eq(evTamper.code, 1, `收件后篡改 entry 须 FAIL，实际 ${evTamper.code}`);
  assert(evTamper.json.checks.find((c) => c.id === 'entry-integrity').status === 'FAIL', 'entry-integrity 须 FAIL');
  assert(evTamper.json.checks.find((c) => c.id === 'package-sha256').status === 'FAIL', 'package-sha256 须 FAIL');
  // 反例②：sealer 被改成被测层自报 → verify 1 FAIL
  const mf2 = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  mf2.sealer = 'agent-self-report';
  fs.writeFileSync(mfPath, JSON.stringify(mf2));
  const evSealer = benchRun('bench-evidence-b02.mjs', ['--runs-dir', evRoot, '--mode', 'verify']);
  eq(evSealer.code, 1, `sealer 被自报须 FAIL，实际 ${evSealer.code}`);
  assert(evSealer.json.checks.find((c) => c.id === 'sealer').status === 'FAIL', 'sealer 须 FAIL');
  // 反例③：缺关键源（hidden-results.json）→ build 2 BLOCKED
  const evBad = path.join(tmp, 'bench', 'evrun-bad');
  fs.mkdirSync(evBad, { recursive: true });
  fs.writeFileSync(path.join(evBad, 'record.json'), JSON.stringify(b02Record()));
  const evBlocked = benchRun('bench-evidence-b02.mjs', ['--runs-dir', evBad,
    '--fixture-dir', bFixtureDir, '--artifact-root', bArtifactRoot, '--mode', 'build']);
  eq(evBlocked.code, 2, `缺关键源须 BLOCKED，实际 ${evBlocked.code}`);
});

test('docs: studio-benchmark B05 状态须诚实（不宣称已验收）', () => {
  const doc = fs.readFileSync(path.join(HERE, '..', 'references', 'studio-benchmark.md'), 'utf8');
  assert(doc.includes('NOT_EXECUTABLE'), '必须保留未实现项诚实标注');
  assert(/启用门槛/.test(doc) && /QA/.test(doc), '须写明 QA 复跑门槛');
  assert(!/B05\s*已(验收|签发)/.test(doc), '不得宣称 B05 已验收/已签发');
});

// ---------- documentation contracts ----------
test('docs: selftest counts stay synchronized and benchmark status stays honest', () => {
  const source = fs.readFileSync(path.join(HERE, 'selftest.mjs'), 'utf8');
  const expected = (source.match(/^\s*test\(/gm) || []).length;
  const skill = fs.readFileSync(path.join(HERE, '..', 'SKILL.md'), 'utf8');
  const tooling = fs.readFileSync(path.join(HERE, '..', 'references', 'tooling.md'), 'utf8');
  const benchmark = fs.readFileSync(path.join(HERE, '..', 'references', 'studio-benchmark.md'), 'utf8');
  const director = fs.readFileSync(path.join(HERE, '..', '..', '..', 'agents', 'miniapp-game-dev.md'), 'utf8');
  assert(skill.includes(`selftest（${expected} 项正反自测）`), 'SKILL.md selftest count drift');
  assert(tooling.includes(`期望 ${expected}/${expected} passed`), 'tooling.md expected summary drift');
  assert(director.includes(`selftest.mjs`) && director.includes(`（${expected} 项）`), 'director selftest count drift');
  assert(benchmark.includes('NOT_EXECUTABLE'), 'benchmark must disclose that unimplemented tasks are not executable');
  assert(!benchmark.includes('每项任务都有：固定输入、隐藏测试'), 'benchmark must not claim missing fixtures exist');
});

// ---------- summary ----------
console.log(`\n${total - failed}/${total} passed${failed ? `, ${failed} failed` : ''}`);
if (failed) process.exit(1);
