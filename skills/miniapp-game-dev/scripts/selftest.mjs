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
