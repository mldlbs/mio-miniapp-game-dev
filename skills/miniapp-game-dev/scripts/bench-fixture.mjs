#!/usr/bin/env node
// 夹具哈希门禁（ADR §3.1 / §3.5）：运行前校验只读夹具完整性，运行后校验夹具未被污染。
// 运行前不符 → BLOCKED(2)（材料不可信，不进判定）；运行后不符 → FAIL(1)（被测层污染夹具）。
// Exit: 0 PASS | 1 FAIL | 2 BLOCKED | 3 usage
import fs from 'node:fs';
import path from 'node:path';
import { readManifest, verifyFixtureDir, writeJson, isoNow, EXIT } from './lib/bench.mjs';

function usage(msg) {
  if (msg) console.error(`usage error: ${msg}`);
  console.error('usage: node bench-fixture.mjs --manifest <fixtures/B05/v1/manifest.json> --dir <input 目录> [--after] [--out <json>]');
  process.exit(EXIT.USAGE);
}
function parseArgs(argv) {
  const o = { manifest: null, dir: null, after: false, out: null };
  const known = new Set(['--manifest', '--dir', '--after', '--out']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') usage();
    if (a === '--after') { o.after = true; continue; }
    if (!known.has(a)) usage(`未知参数 ${a}`);
    if (i + 1 >= argv.length) usage(`${a} 缺值`);
    o[a.slice(2)] = argv[++i];
  }
  if (!o.manifest || !o.dir) usage('必须提供 --manifest 与 --dir');
  return o;
}

const opts = parseArgs(process.argv.slice(2));
const manifestPath = path.resolve(opts.manifest);
const dir = path.resolve(opts.dir);
const mode = opts.after ? 'after' : 'before';

function report(v, extra = {}) {
  return {
    schemaVersion: 'bench.fixture-check/1',
    taskId: 'B05',
    mode,
    verdict: v,
    manifest: manifestPath,
    dir,
    ...extra,
    note: mode === 'after'
      ? '运行后哈希不符按 FAIL（夹具污染）处理；before 基线取自 manifest 声明的 sha256'
      : '运行前哈希不符按 BLOCKED（材料不可信）处理，不进判定',
    generatedAt: isoNow(),
  };
}

function emit(r) {
  console.log(JSON.stringify(r, null, 2));
  if (opts.out) {
    try { writeJson(opts.out, r); } catch (e) { console.error(`无法写报告 ${opts.out}: ${e.message}`); }
  }
  process.exit(r.verdict === 'PASS' ? EXIT.PASS : r.verdict === 'FAIL' ? EXIT.FAIL : EXIT.BLOCKED);
}

// 材料缺失/不可读 → BLOCKED，不崩（QA 生成夹具期间可安全调用）
let manifest;
try {
  manifest = readManifest(manifestPath, 'bench.fixture/1');
} catch (e) {
  emit(report('BLOCKED', { reason: `夹具 manifest 不可读或校验失败: ${e.message}`, code: e.code || 'BENCH_UNREADABLE' }));
}
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
  emit(report('BLOCKED', { reason: `夹具输入目录不存在或不是目录: ${dir}` }));
}

let verified;
try {
  verified = verifyFixtureDir(dir, manifest);
} catch (e) {
  emit(report('BLOCKED', { reason: `夹具校验异常: ${e.message}`, code: e.code || 'BENCH_UNREADABLE' }));
}

// 逐文件路径 + 期望/实际 sha256 明示；bundle 差单列
const changes = verified.fileDiffs.map((d) => ({
  path: d.path,
  type: d.type,
  beforeSha256: d.expectedSha256 || null,
  afterSha256: d.actualSha256 || null,
  detail: d.message || null,
}));
const detail = {
  checkedFiles: manifest.files.length,
  diffs: changes,
  bundle: {
    beforeSha256: verified.bundle.expected,
    afterSha256: verified.bundle.actual,
    ok: verified.bundle.ok,
  },
};
if (verified.ok) emit(report('PASS', detail));
emit(report(mode === 'after' ? 'FAIL' : 'BLOCKED', {
  ...detail,
  reason: mode === 'after'
    ? `运行后夹具被写入/篡改：${changes.length} 个文件差异，bundle ${verified.bundle.expected} -> ${verified.bundle.actual}`
    : `运行前夹具不完整：${changes.length} 个文件差异，bundle ${verified.bundle.expected} -> ${verified.bundle.actual}`,
}));
