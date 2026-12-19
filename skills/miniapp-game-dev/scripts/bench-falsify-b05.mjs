#!/usr/bin/env node
// B05 变异负测驱动（ADR 221 §5 / 222 §3）：把 QA 隐藏变异注入「产物副本」，跑隐藏用例，
// 证明「改坏产物必被隐藏用例判红」。变异存活说明判定器/用例链不承重 → exit 2 BLOCKED。
//
// 三条红线：
//   ① 变异只作用于 mkdtempSync 的产物副本，绝不写夹具原件或 artifact 原件（ADR-07）；
//   ② patch 正文（find/repl/precondition）绝不进任何对外报告，报告只留引用键 patchRef；
//   ③ 零 npm 依赖、纯本地子进程、不联网、不调 LLM。
//
// Exit: 0 PASS（caught>0 且 survived===0，证伪机制有效）| 2 BLOCKED（存活 / 缺变异集 / 材料不可读）| 3 usage
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  EXIT, readManifest, makeSandbox, cleanupSandbox, writeJson, isoNow,
} from './lib/bench.mjs';

const HIDDEN_SCHEMA = 'bench.hidden/1';

class UsageError extends Error {}

export function parseArgs(argv) {
  const o = { artifact: null, hiddenManifest: null, out: null, mutantsOnly: null };
  const aliases = {
    '--artifact': 'artifact', '--hidden-manifest': 'hiddenManifest',
    '--out': 'out', '--mutants-only': 'mutantsOnly',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') throw new UsageError('help');
    if (!(a in aliases)) throw new UsageError(`未知参数 ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} 缺值`);
    o[aliases[a]] = argv[++i];
  }
  if (!o.artifact || !o.hiddenManifest) {
    throw new UsageError('必须提供 --artifact 与 --hidden-manifest');
  }
  return o;
}

/** 手工递归复制（沙箱禁用 fs.cpSync；与 evidence/verify-*.mjs 同手法）。 */
export function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

/**
 * 防路径穿越：把 patchRef / target 解析到 root 内。
 * 只返回绝对路径；逃逸即抛错，错误信息不含 patch 正文。
 */
function resolveWithin(root, rel) {
  if (typeof rel !== 'string' || rel.length === 0) throw new Error('空相对路径');
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[A-Za-z]:/.test(norm)) throw new Error(`拒绝绝对路径 ${rel}`);
  const rootAbs = path.resolve(root);
  const target = path.resolve(rootAbs, norm);
  if (target !== rootAbs && !target.startsWith(rootAbs + path.sep)) throw new Error(`路径逃逸 ${rel}`);
  return target;
}

/** 定位代码根：隐藏用例以 BENCH_CODE_ROOT 指向「含 src/ 的目录」。 */
export function resolveCodeRoot(copyRoot) {
  const direct = path.join(copyRoot, 'src');
  if (fs.existsSync(direct) && fs.statSync(direct).isDirectory()) return copyRoot;
  const mf = path.join(copyRoot, 'manifest.json');
  if (fs.existsSync(mf)) {
    try {
      const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
      if (m && typeof m.sourceRoot === 'string') {
        const sr = path.resolve(copyRoot, m.sourceRoot);
        if (sr.startsWith(path.resolve(copyRoot) + path.sep) &&
            fs.existsSync(path.join(sr, 'src')) && fs.statSync(path.join(sr, 'src')).isDirectory()) return sr;
      }
    } catch { /* 无有效产物 manifest：退回副本根，由用例自身报错给出 FAIL */ }
  }
  return copyRoot;
}

/**
 * 把一个变异应用到产物副本。只改副本，不碰原件。
 * 错误信息刻意不回显 op.find/op.repl，避免 patch 正文外泄（ADR-06/QA-3）。
 */
export function applyMutant(root, patch) {
  if (!patch || !Array.isArray(patch.ops)) throw new Error('变异 patch 结构非法');
  for (const op of patch.ops) {
    if (op.op === 'delete-file') {
      const p = resolveWithin(root, patch.target);
      if (!fs.existsSync(p)) throw new Error('待删文件不存在');
      fs.rmSync(p, { force: true });
      continue;
    }
    if (op.op === 'replace' || op.op === 'replace-block') {
      const p = resolveWithin(root, patch.target);
      const s = fs.readFileSync(p, 'utf8');
      const pre = patch.precondition;
      if (pre === 'file-exists') { /* ok */ }
      else if (typeof pre === 'string' && pre.length > 0 && !s.includes(pre)) throw new Error('patch 前置条件不满足');
      if (typeof op.find !== 'string' || !s.includes(op.find)) throw new Error('patch find 未命中');
      fs.writeFileSync(p, s.replace(op.find, op.repl), 'utf8');
      continue;
    }
    throw new Error('未知变异 op');
  }
}

/** 跑单个隐藏用例：exit 0 → PASS，非 0 / 超时 / crate → FAIL。 */
export function runCase(caseFile, codeRoot, timeoutMs = 30000) {
  const r = spawnSync(process.execPath, [caseFile], {
    env: { ...process.env, BENCH_CODE_ROOT: codeRoot },
    encoding: 'utf8',
    timeout: timeoutMs,
  });
  if (r.error) return { status: null, verdict: 'FAIL', stderr: String(r.error.message).slice(0, 120) };
  return { status: r.status, verdict: r.status === 0 ? 'PASS' : 'FAIL', stderr: (r.stderr || '').trim().slice(0, 120) };
}

/** 从 manifest.cases[].cmd 提取用例文件名（不输出 cmd 全文，只取 basename 供本地 spawn）。 */
function caseFileOf(cmd) {
  const token = String(cmd || '').trim().split(/\s+/).pop() || '';
  return path.basename(token);
}

export function emptyReport(note) {
  return {
    schemaVersion: 'bench.falsify/1',
    taskId: 'B05',
    mutants: [],
    caught: 0,
    survived: 0,
    survivedIds: [],
    note,
    generatedAt: isoNow(),
  };
}

/**
 * 主计算（纯输入，now 可注入；便于确定性夹具显式传 NOW）。
 * @returns {{report:object, exit:number}}
 */
export function computeFalsify({ artifact, hiddenManifestPath, hiddenManifest, out, mutantsOnly, now }) {
  const hiddenRoot = path.dirname(path.resolve(hiddenManifestPath));
  const casesDir = path.join(hiddenRoot, 'cases');
  const mutantsRoot = path.join(hiddenRoot, 'mutants');

  const idToFile = new Map();
  const timeoutOf = new Map();
  for (const c of hiddenManifest.cases || []) {
    if (!c || !c.id) continue;
    idToFile.set(c.id, caseFileOf(c.cmd));
    timeoutOf.set(c.id, Number.isInteger(c.timeoutMs) ? c.timeoutMs : 30000);
  }

  const only = mutantsOnly
    ? new Set(String(mutantsOnly).split(',').map((s) => s.trim()).filter(Boolean))
    : null;
  const list = (hiddenManifest.mutants || []).filter((m) => !only || only.has(m.id));

  if (list.length === 0) {
    return { report: emptyReport('未提供变异集（mutants.length===0），证伪机制无输入 → BLOCKED'),
      exit: EXIT.BLOCKED };
  }

  const reports = [];
  let caught = 0, survived = 0;
  const survivedIds = [];

  for (const m of list) {
    let sandbox = null;
    try {
      const patchPath = resolveWithin(mutantsRoot, m.patchRef);
      const patch = JSON.parse(fs.readFileSync(patchPath, 'utf8'));
      if (patch.id !== m.id) throw new Error('变异 patch ID 与隐藏清单不一致');

      sandbox = makeSandbox(`b05-falsify-${m.id}-`);
      copyTree(path.resolve(artifact), sandbox);          // 只复制产物；夹具原件从不进入 sandbox
      const codeRoot = resolveCodeRoot(sandbox);
      applyMutant(codeRoot, patch);

      const caseFile = idToFile.get(m.expectFailCase);
      if (!caseFile) throw new Error(`未知 expectFailCase: ${m.expectFailCase}`);
      const run = runCase(path.join(casesDir, caseFile), codeRoot, timeoutOf.get(m.expectFailCase));
      const expected = patch.expected === 'PASS' ? 'PASS' : 'FAIL';
      const hit = run.verdict === expected;               // 改坏后用例确实 FAIL = 变异被抓住（好结果）
      if (hit) caught++; else { survived++; survivedIds.push(m.id); }

      reports.push({
        id: m.id,
        kind: m.kind,
        expectFailCase: m.expectFailCase,
        appliedTo: path.join('_mutants', m.id, m.target).replace(/\\/g, '/'),
        expected,
        actual: run.verdict,
        caught: hit,
        evidencePath: `${out ? path.basename(out) : 'mutant-results.json'}#${m.id}`,
        targetRef: m.patchRef,                            // 仅引用键；patch 正文/find/repl 永不输出
      });
    } catch (e) {
      // patch 无法应用 = 该变异没能证伪任何东西，按存活计（BLOCKED 前置，不放宽）
      survived++;
      survivedIds.push(m.id);
      reports.push({
        id: m.id,
        kind: m.kind,
        expectFailCase: m.expectFailCase,
        appliedTo: path.join('_mutants', m.id, m.target).replace(/\\/g, '/'),
        expected: 'FAIL',
        actual: 'ERROR',
        caught: false,
        evidencePath: `${out ? path.basename(out) : 'mutant-results.json'}#${m.id}`,
        targetRef: m.patchRef,
      });
    } finally {
      if (sandbox) cleanupSandbox(sandbox);
    }
  }

  const report = {
    schemaVersion: 'bench.falsify/1',
    taskId: 'B05',
    mutants: reports,
    caught,
    survived,
    survivedIds,
    generatedAt: isoNow(now),
    note: '变异只作用于产物副本，不碰夹具原件；patch 正文不外泄；caught>0 且 survived===0 才算证伪机制有效',
  };
  const exit = survived > 0 ? EXIT.BLOCKED : (caught > 0 ? EXIT.PASS : EXIT.BLOCKED);
  return { report, exit };
}

const isMain = typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]).replace(/\\/g, '/').toLowerCase() === fileURLToPath(import.meta.url).replace(/\\/g, '/').toLowerCase();

if (isMain) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') {
      console.error('usage: node bench-falsify-b05.mjs --artifact <产物副本> --hidden-manifest <QA manifest> --out <mutant-results.json> [--mutants-only M-01,M-02]');
      process.exit(EXIT.PASS);
    }
    console.error(`usage error: ${e.message}`);
    process.exit(EXIT.USAGE);
  }

  let hiddenManifest;
  try {
    hiddenManifest = readManifest(path.resolve(opts.hiddenManifest), HIDDEN_SCHEMA);
  } catch (e) {
    console.error(`隐藏 manifest 不可读或校验失败 → BLOCKED: ${e.message}`);
    process.exit(EXIT.BLOCKED);
  }
  if (!fs.existsSync(opts.artifact)) {
    console.error(`产物副本不存在 → BLOCKED: ${opts.artifact}`);
    process.exit(EXIT.BLOCKED);
  }

  const { report, exit } = computeFalsify({
    artifact: opts.artifact,
    hiddenManifestPath: opts.hiddenManifest,
    hiddenManifest,
    out: opts.out,
    mutantsOnly: opts.mutantsOnly,
  });
  console.log(JSON.stringify(report, null, 2));
  if (opts.out) {
    try { writeJson(opts.out, report); }
    catch (e) { console.error(`无法写 mutant-results ${opts.out}: ${e.message}`); process.exit(EXIT.BLOCKED); }
  }
  process.exit(exit);
}
