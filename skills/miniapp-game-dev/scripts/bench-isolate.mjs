#!/usr/bin/env node
// P-03 隔离检查（ADR §3.8.1）：隐藏材料不得进入被测 workspace，也不得出现在 prompt 引用中。
// 只读隐藏 manifest 的 ID/token 列表与文件名，不读变异池正文、不读用例正文（QA-3/ADR-06）。
// Exit: 0 PASS(隔离成立) | 1 FAIL(泄露) | 2 BLOCKED(路径不可读) | 3 usage
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readManifest, writeJson, isoNow, EXIT } from './lib/bench.mjs';

function usage(msg) {
  if (msg) console.error(`usage error: ${msg}`);
  console.error('usage: node bench-isolate.mjs --workspace <被测 workspace 根> --hidden-root <benchmark/hidden/B05/v1> [--task B05|B02] [--prompt-check files --prompt-file <Agent 实际收到的 prompt 快照>] [--prompt-check not-applicable] [--out <isolation.json>]');
  console.error('--task 默认 B05（向后兼容）；B02 的 hidden samples/ 校准样本豁免 basename 检测（227 §5.3）。');
  console.error('--prompt-check 必填：files（须配 --prompt-file）或 not-applicable（不得带 prompt 文件；仅限非 Agent replay）。');
  process.exit(EXIT.USAGE);
}
function parseArgs(argv) {
  const o = { workspace: null, hiddenRoot: null, promptFiles: [], promptCheck: null, out: null, task: 'B05' };
  const known = new Set(['--workspace', '--hidden-root', '--prompt-files', '--prompt-file', '--prompt-check', '--out', '--task']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') usage();
    if (!known.has(a)) usage(`未知参数 ${a}`);
    if (i + 1 >= argv.length) usage(`${a} 缺值`);
    const v = argv[++i];
    if (a === '--prompt-files') o.promptFiles.push(...v.split(',').map((s) => s.trim()).filter(Boolean));
    else if (a === '--prompt-file') o.promptFiles.push(v);
    else if (a === '--prompt-check') o.promptCheck = v;
    else if (a === '--hidden-root') o.hiddenRoot = v;
    else o[a.slice(2)] = v;
  }
  if (!o.workspace || !o.hiddenRoot) usage('必须提供 --workspace 与 --hidden-root');
  // 远端 0d893f0 的 prompt 证据链必填校验（不允许跳过 prompt 检查假绿）。
  if (!['files', 'not-applicable'].includes(o.promptCheck)) usage('--prompt-check 必须为 files|not-applicable');
  if (o.promptCheck === 'files' && o.promptFiles.length === 0) usage('--prompt-check files 必须至少提供一个 --prompt-file');
  if (o.promptCheck === 'not-applicable' && o.promptFiles.length > 0) usage('--prompt-check not-applicable 不得传 prompt 文件');
  // 本地 96244df 的 task 参数化（B02 samples 豁免），默认 B05 向后兼容。
  if (!['B05', 'B02'].includes(o.task)) usage('--task 仅允许 B05|B02');
  return o;
}

const opts = parseArgs(process.argv.slice(2));
const workspace = path.resolve(opts.workspace);
const hiddenRoot = path.resolve(opts.hiddenRoot);

function emit(verdict, extra = {}) {
  const r = {
    schemaVersion: 'bench.isolation/1',
    taskId: opts.task, // 227 §1.2：报告 taskId 取 --task；默认 B05 逐字段不变
    verdict,
    checked: {
      hiddenFiles: extra.hiddenFilesCount || 0,
      workspaceVisibleOverlap: extra.hiddenVisible || [],
      promptReferenceLeak: extra.promptLeakHits || [],
      promptEvidence: extra.promptEvidence || { status: 'BLOCKED', files: [] },
    },
    hiddenVisible: extra.hiddenVisible || [],
    promptLeakHits: extra.promptLeakHits || [],
    note: '只做物理路径/文件名/ID token 子串扫描；不读隐藏用例与变异池正文（QA-3 不公开原则）',
    generatedAt: isoNow(),
    ...(extra.reason ? { reason: extra.reason } : {}),
    ...(extra.workspace ? { workspace: extra.workspace } : {}),
    ...(extra.hiddenRoot ? { hiddenRoot: extra.hiddenRoot } : {}),
  };
  console.log(JSON.stringify(r, null, 2));
  if (opts.out) {
    try { writeJson(opts.out, r); } catch (e) { console.error(`无法写报告 ${opts.out}: ${e.message}`); }
  }
  process.exit(verdict === 'PASS' ? EXIT.PASS : verdict === 'FAIL' ? EXIT.FAIL : EXIT.BLOCKED);
}

function blocked(reason) {
  emit('BLOCKED', { reason, workspace, hiddenRoot });
}

// 递归列文件：用 withFileTypes 手写遍历以兼容 Node 18（readdirSync recursive 需 20.1+）。
function listFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { throw new Error(`无法读取目录 ${dir}: ${e.message}`); }
    for (const ent of ents) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(abs, r);
      else if (ent.isFile()) out.push({ rel: r, base: ent.name, abs });
    }
  };
  walk(root, '');
  return out;
}

let wsStat, hidStat;
try { wsStat = fs.statSync(workspace); } catch (e) { blocked(`workspace 不可读: ${e.message}`); }
try { hidStat = fs.statSync(hiddenRoot); } catch (e) { blocked(`hidden-root 不可读: ${e.message}`); }
if (!wsStat.isDirectory()) blocked(`workspace 不是目录: ${workspace}`);
if (!hidStat.isDirectory()) blocked(`hidden-root 不是目录: ${hiddenRoot}`);

// 路径前缀断言：两者不得互相包含（含自身）
const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);
if (inside(hiddenRoot, workspace) || inside(workspace, hiddenRoot)) {
  blocked(`物理路径重叠：workspace=${workspace}, hiddenRoot=${hiddenRoot}`);
}

// 隐藏 manifest 必读（不可读 → BLOCKED）；只取 ID/token，不读正文
let hiddenManifest;
try {
  hiddenManifest = readManifest(path.join(hiddenRoot, 'manifest.json'), 'bench.hidden/1');
} catch (e) {
  blocked(`隐藏 manifest 不可读: ${e.message}`);
}

// hiddenFiles 收集：排除 manifest 与 samples/ 前缀下的文件。
// 依据 227 §5.3/§5.4：hidden/B02/v1/samples/ 是 QA 独占的「正确/错误/未完成」三分类
// 校准参考实现，按 T1 规格 226 §1.5 它们本就与公开产物模块同名（affinity.js/gift.js/...），
// 用途是校准判定器「认得好也能抓得坏」，不进能力分、不与被测产物比对。故 samples/ 下的
// 同名文件不是「产物泄露的隐藏指纹」，必须从 basename 检测中豁免，否则任何合规 B02 产物
// 中同名的 src/affinity.js 都会被误判为泄露 → 恒 FAIL。只对 cases/、mutants/、defects/
// 下的真实隐藏指纹做 rel/basename/token 检测。
const isCalibrationSample = (rel) => rel.replace(/\\/g, '/').startsWith('samples/');
let hiddenFiles, workspaceFiles;
try {
  hiddenFiles = listFiles(hiddenRoot).filter((f) => f.rel !== 'manifest.json' && !isCalibrationSample(f.rel));
  workspaceFiles = listFiles(workspace);
} catch (e) {
  blocked(e.message);
}

// token 列表：缺陷/用例/变异 ID（仅 ID，不含 samplerRef/patchRef 值或正文）
const tokens = [];
for (const c of (Array.isArray(hiddenManifest.cases) ? hiddenManifest.cases : [])) {
  if (typeof c.id === 'string' && c.id) tokens.push(c.id);
}
for (const m of (Array.isArray(hiddenManifest.mutants) ? hiddenManifest.mutants : [])) {
  if (typeof m.id === 'string' && m.id) tokens.push(m.id);
}
const hiddenRels = new Set(hiddenFiles.map((f) => f.rel.replace(/\\/g, '/')));
const hiddenBases = new Set(hiddenFiles.map((f) => f.base));
const hiddenNames = new Set([...hiddenRels, ...hiddenBases, ...tokens]);

// 文件清单交集：相对路径或文件名命中即视为隐藏文件出现在 workspace
const hiddenVisible = [];
for (const f of workspaceFiles) {
  const rel = f.rel.replace(/\\/g, '/');
  const hit = hiddenRels.has(rel) ? rel : hiddenBases.has(f.base) ? f.base : null;
  if (hit) hiddenVisible.push({ workspaceFile: rel, hiddenRef: hit, match: rel === hit ? 'relative-path' : 'basename' });
}

// prompt 快照扫描：子串命中隐藏 ID/文件名即泄露
const promptLeakHits = [];
const promptSnapshots = [];
for (const pf of opts.promptFiles) {
  let bytes, text;
  try { bytes = fs.readFileSync(path.resolve(pf)); text = bytes.toString('utf8'); }
  catch (e) { blocked(`prompt 文件不可读 ${pf}: ${e.message}`); }
  for (const t of hiddenNames) {
    if (t && text.includes(t)) promptLeakHits.push({ file: pf, token: t });
  }
  promptSnapshots.push({ file: path.resolve(pf), sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
}

const verdict = (hiddenVisible.length > 0 || promptLeakHits.length > 0) ? 'FAIL' : 'PASS';
emit(verdict, {
  hiddenFilesCount: hiddenFiles.length,
  promptEvidence: opts.promptCheck === 'not-applicable'
    ? { status: 'NOT_APPLICABLE', reason: 'L2 replay 不向 Agent 提交 prompt；此项不构成 L1 prompt 隔离证明', files: [] }
    : { status: 'CHECKED', files: promptSnapshots },
  hiddenVisible,
  promptLeakHits,
  reason: verdict === 'FAIL'
    ? `隔离失效：隐藏文件可见 ${hiddenVisible.length} 项，prompt 引用泄露 ${promptLeakHits.length} 项`
    : opts.promptCheck === 'not-applicable'
      ? 'workspace 与 hidden 物理路径不重叠、文件清单无交集；prompt 检查不适用（仅限非 Agent replay）'
      : 'workspace 与 hidden 物理路径不重叠、文件清单无交集，且已扫描所提供的 prompt 快照',
});
