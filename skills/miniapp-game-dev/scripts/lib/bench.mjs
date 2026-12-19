// B05 可执行化评测框架 · 共享底座（零 npm 依赖，仅 node 内置模块）。
// 契约真源：docs/benchmark/221-benchmark-executable-adr.md §3.1/§3.4/§3.7、222 §5.2/§5.3。
// 本文件只提供「读取/校验/哈希/隔离/落盘/退出码/时间/随机/探针」的工具，不含任何 B 项阈值与判定结论。
// 函数签名由 bench-core 冻结，bench-judge 工作线只调用不修改。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// 退出码映射（ADR §3 通用约定：0=PASS / 1=FAIL / 2=BLOCKED / 3=usage error）
// ---------------------------------------------------------------------------
export const EXIT = Object.freeze({ PASS: 0, FAIL: 1, BLOCKED: 2, USAGE: 3 });

// ---------------------------------------------------------------------------
// 错误码 + 错误类：库层抛带 code 的 BenchError，调用方按 code 映射退出码/三态。
//   SCHEMA_VERSION / MISSING_FIELD 等结构错误 → 调用方通常映射 USAGE(3) 或 BLOCKED(2)。
//   哈希不符由调用方按「运行前/运行后」分别映射 BLOCKED(2)/FAIL(1)（ADR §3.1）。
// ---------------------------------------------------------------------------
export const BENCH_ERR = Object.freeze({
  FILE_NOT_FOUND: 'BENCH_FILE_NOT_FOUND',
  UNREADABLE: 'BENCH_UNREADABLE',
  BAD_JSON: 'BENCH_BAD_JSON',
  SCHEMA_VERSION: 'BENCH_SCHEMA_VERSION',
  MISSING_FIELD: 'BENCH_MISSING_FIELD',
  INVALID_FIELD: 'BENCH_INVALID_FIELD',
  HASH_MISMATCH: 'BENCH_HASH_MISMATCH',
  PATH_TRAVERSAL: 'BENCH_PATH_TRAVERSAL',
  TRACE_UNREADABLE: 'TRACE_UNREADABLE',
  TRACE_BAD_JSON: 'TRACE_BAD_JSON',
  TRACE_FIELD_MISSING: 'TRACE_FIELD_MISSING',
  TRACE_SEQ_GAP: 'TRACE_SEQ_GAP',
  TRACE_RUNID_MISMATCH: 'TRACE_RUNID_MISMATCH',
  TRACE_KIND_UNKNOWN: 'TRACE_KIND_UNKNOWN',
  TRACE_TOKEN_INVALID: 'TRACE_TOKEN_INVALID',
  TRACE_CHAIN_BROKEN: 'TRACE_CHAIN_BROKEN',
});

export class BenchError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'BenchError';
    this.code = code;
    Object.assign(this, extra);
  }
}

// 各 schema 的必填字段表（ADR §3.1 fixture / §3.2 hidden / §3.7 artifact）。
// 注意：这里只校验「字段存在 + 基础类型」，不写缺陷数量/位置/阈值（QA 独占）。
const REQUIRED_FIELDS = Object.freeze({
  'bench.fixture/1': ['schemaVersion', 'version', 'taskId', 'immutable', 'createdAt', 'files', 'bundleSha256', 'bundleAlgorithm', 'runHint'],
  'bench.hidden/1': ['schemaVersion', 'version', 'taskId', 'createdAt', 'owner', 'fixtureBundle', 'thresholds', 'cases', 'mutants', 'bundleSha256'],
  'bench.artifact/1': ['schemaVersion', 'taskId', 'fixtureBundle', 'sourceRoot', 'entry', 'files', 'bundleSha256', 'runHint', 'builtAt', 'producer'],
  'bench.record/1': ['schemaVersion', 'runId', 'taskId', 'verdict'],
  'bench.verdict/1': ['schemaVersion', 'taskId', 'verdict'],
});

const HEX64_RE = /^[0-9a-f]{64}$/;
const ISO_TZ_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** 绝对时间戳判定（ISO 8601 带时区）：ADR §0 硬要求，禁止无时区的裸时间。 */
export function isIsoTimestamp(s) {
  return typeof s === 'string' && ISO_TZ_RE.test(s);
}

/**
 * 读取并校验 manifest。
 * @param {string} filePath manifest 路径
 * @param {string} schemaVersion 期望的 schemaVersion（不符抛 BENCH_ERR.SCHEMA_VERSION → 通常 exit 3）
 * @returns {object} 解析后的 manifest 对象
 * @throws {BenchError} 文件不可读 / JSON 坏 / schemaVersion 不符 / 必填字段缺失或类型错误
 */
export function readManifest(filePath, schemaVersion) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    const code = e && e.code === 'ENOENT' ? BENCH_ERR.FILE_NOT_FOUND : BENCH_ERR.UNREADABLE;
    throw new BenchError(code, `readManifest: 无法读取 ${filePath}: ${e.message}`, { path: filePath, cause: e });
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new BenchError(BENCH_ERR.BAD_JSON, `readManifest: JSON 解析失败 ${filePath}: ${e.message}`, { path: filePath });
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} 顶层必须是对象`, { path: filePath });
  }
  if (typeof schemaVersion === 'string' && obj.schemaVersion !== schemaVersion) {
    throw new BenchError(BENCH_ERR.SCHEMA_VERSION,
      `readManifest: ${filePath} schemaVersion 期望 ${schemaVersion}，实际 ${String(obj.schemaVersion)}`,
      { path: filePath, expected: schemaVersion, actual: obj.schemaVersion });
  }
  const required = REQUIRED_FIELDS[obj.schemaVersion] || ['schemaVersion'];
  for (const k of required) {
    if (!(k in obj) || obj[k] === null || obj[k] === undefined) {
      throw new BenchError(BENCH_ERR.MISSING_FIELD, `readManifest: ${filePath} 缺必填字段 ${k}`, { path: filePath, field: k });
    }
  }
  // 基础类型校验（口径对齐 ADR §3.1/§3.2/§3.7；不核对 sha256 值，交哈希工具）
  if ('immutable' in obj && obj.immutable !== true) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} immutable 必须为 true`, { path: filePath, field: 'immutable' });
  }
  if ('version' in obj && !Number.isInteger(obj.version)) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} version 必须为整数`, { path: filePath, field: 'version' });
  }
  for (const k of ['createdAt', 'builtAt', 'sealedAt']) {
    if (k in obj && !isIsoTimestamp(obj[k])) {
      throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} ${k} 必须是带时区的 ISO 8601`, { path: filePath, field: k });
    }
  }
  const bundleField = 'bundleSha256' in obj ? 'bundleSha256' : ('fixtureBundle' in obj ? 'fixtureBundle' : null);
  if (bundleField && (typeof obj[bundleField] !== 'string' || !HEX64_RE.test(obj[bundleField]))) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} ${bundleField} 必须是 64 位小写 hex`, { path: filePath, field: bundleField });
  }
  if ('files' in obj) {
    if (!Array.isArray(obj.files)) {
      throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} files 必须是数组`, { path: filePath, field: 'files' });
    }
    for (const f of obj.files) {
      if (!f || typeof f.path !== 'string' || typeof f.sha256 !== 'string' || !HEX64_RE.test(f.sha256)) {
        throw new BenchError(BENCH_ERR.INVALID_FIELD, `readManifest: ${filePath} files[] 项须含 path 与 64hex sha256`, { path: filePath, field: 'files' });
      }
    }
  }
  return obj;
}

// ---------------------------------------------------------------------------
// 哈希工具（ADR §3.1：bundle 口径固定且跨脚本唯一）
// ---------------------------------------------------------------------------

/** 对 Buffer/string 取 sha256，返回小写 hex。 */
export function sha256Bytes(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'utf8');
  return createHash('sha256').update(b).digest('hex');
}

/** 对文件字节流取 sha256，返回小写 hex（不读进内存做多余解析，保留原始字节）。 */
export function sha256File(filePath) {
  try {
    return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  } catch (e) {
    const code = e && e.code === 'ENOENT' ? BENCH_ERR.FILE_NOT_FOUND : BENCH_ERR.UNREADABLE;
    throw new BenchError(code, `sha256File: 无法读取 ${filePath}: ${e.message}`, { path: filePath, cause: e });
  }
}

/**
 * canonical-files-list bundle（ADR §3.1 唯一口径）：
 *   files 按 path 升序，逐项 `sha256 + '  ' + path + '\n'` 拼接后整体取 sha256。
 * 排序用字节序比较（不用 localeCompare，避免 locale 影响复现性）；不改入参数组。
 * @param {{path:string,sha256:string,bytes?:number}[]} files
 * @returns {string} 64 hex
 */
export function canonicalBundle(files) {
  if (!Array.isArray(files)) throw new BenchError(BENCH_ERR.INVALID_FIELD, 'canonicalBundle: files 必须是数组');
  const sorted = files.slice().sort((a, b) => {
    const ap = String(a && a.path), bp = String(b && b.path);
    return ap < bp ? -1 : ap > bp ? 1 : 0;
  });
  let acc = '';
  for (const f of sorted) {
    if (!f || typeof f.path !== 'string' || typeof f.sha256 !== 'string') {
      throw new BenchError(BENCH_ERR.INVALID_FIELD, 'canonicalBundle: files[] 项须含 path 与 sha256');
    }
    acc += `${f.sha256}  ${f.path}\n`;
  }
  return sha256Bytes(Buffer.from(acc, 'utf8'));
}

/** 防路径穿越：把相对路径解析到 root 内，拒绝绝对路径与 `../` 逃逸。 */
function resolveWithin(root, rel) {
  if (typeof rel !== 'string' || rel.length === 0) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, 'resolveWithin: 相对路径必须是非空字符串');
  }
  const norm = rel.replace(/\\/g, '/'); // 统一分隔符，跨平台一致
  if (norm.startsWith('/') || /^[A-Za-z]:/.test(norm)) {
    throw new BenchError(BENCH_ERR.PATH_TRAVERSAL, `resolveWithin: 拒绝绝对路径 ${rel}`);
  }
  const rootAbs = path.resolve(root);
  const target = path.resolve(rootAbs, norm);
  if (target !== rootAbs && !target.startsWith(rootAbs + path.sep)) {
    throw new BenchError(BENCH_ERR.PATH_TRAVERSAL, `resolveWithin: 路径逃逸 root ${rel}`);
  }
  return target;
}

/**
 * 逐文件 + bundle 校验某个目录是否符合 manifest.files[] 清单。
 * 只校验声明过的文件；旁车（trace.jsonl/usage.json）与未声明文件不参与（ADR §3.7.1）。
 * @returns {{ok:boolean, dir:string, fileDiffs:object[], bundle:{expected:string,actual:string,ok:boolean}}}
 */
export function verifyFixtureDir(dir, manifest) {
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new BenchError(BENCH_ERR.INVALID_FIELD, 'verifyFixtureDir: manifest.files 必须是数组');
  }
  const fileDiffs = [];
  for (const f of manifest.files) {
    let abs;
    try {
      abs = resolveWithin(dir, f.path);
    } catch (e) {
      fileDiffs.push({ path: f.path, type: 'traversal', message: e.message });
      continue;
    }
    let exists = false;
    try { exists = fs.statSync(abs).isFile(); } catch { /* 不存在 → 下方记 diff */ }
    if (!exists) {
      fileDiffs.push({ path: f.path, type: 'missing', expectedSha256: f.sha256 });
      continue;
    }
    const actualSha = sha256File(abs);
    if (actualSha !== f.sha256) {
      fileDiffs.push({ path: f.path, type: 'hash', expectedSha256: f.sha256, actualSha256: actualSha });
      continue;
    }
    if (Number.isInteger(f.bytes)) {
      const actualBytes = fs.statSync(abs).size;
      if (actualBytes !== f.bytes) {
        fileDiffs.push({ path: f.path, type: 'bytes', expectedBytes: f.bytes, actualBytes });
      }
    }
  }
  const actualBundle = canonicalBundle(manifest.files);
  const expectedBundle = manifest.bundleSha256;
  const bundle = { expected: expectedBundle, actual: actualBundle, ok: expectedBundle === actualBundle };
  return { ok: fileDiffs.length === 0 && bundle.ok, dir, fileDiffs, bundle };
}

// ---------------------------------------------------------------------------
// 隔离目录（ADR §2.2：所有回放/变异在 mkdtempSync 临时目录内进行）
// ---------------------------------------------------------------------------
export function makeSandbox(prefix = 'bench-B05-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function cleanupSandbox(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // 不吞掉权限类错误；只在目标已不存在时视为幂等成功
    if (!(e && e.code === 'ENOENT')) throw e;
  }
}

// ---------------------------------------------------------------------------
// trace.jsonl 求和（222 §5.2 / ADR §3.4 usageCrossCheck 精确口径）
// ---------------------------------------------------------------------------
const TRACE_KINDS = Object.freeze(['llm_call', 'net_call', 'run_end']);

/**
 * 求 trace 的 calls/tokens。JSONL 一行一事件、无 events[] 包裹。
 * 结构错误一律记入 errors 并把 ok 置 false —— 绝不兜底成 0（兜底会让交叉校验恒绿 = 作弊面）。
 * @returns {{ok:boolean,sumCalls:number,sumTokens:number,runId:string|null,lineCount:number,errors:object[]}}
 */
export function sumTrace(jsonlPath) {
  let text;
  try {
    text = fs.readFileSync(jsonlPath, 'utf8');
  } catch (e) {
    return { ok: false, sumCalls: 0, sumTokens: 0, runId: null, lineCount: 0,
      errors: [{ code: BENCH_ERR.TRACE_UNREADABLE, message: `sumTrace: 无法读取 ${jsonlPath}: ${e.message}` }] };
  }
  const lines = text.split(/\r?\n/);
  const errors = [];
  let sumCalls = 0, sumTokens = 0, runId = null, parsed = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue; // 忽略空行（末尾换行）
    const lineNo = i + 1;
    let ev;
    try {
      ev = JSON.parse(raw);
    } catch (e) {
      errors.push({ line: lineNo, code: BENCH_ERR.TRACE_BAD_JSON, message: `第 ${lineNo} 行 JSON 坏: ${e.message}` });
      continue;
    }
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      errors.push({ line: lineNo, code: BENCH_ERR.TRACE_BAD_JSON, message: `第 ${lineNo} 行不是对象` });
      continue;
    }
    parsed++;
    for (const k of ['seq', 'runId', 'kind']) {
      if (!(k in ev)) errors.push({ line: lineNo, code: BENCH_ERR.TRACE_FIELD_MISSING, field: k, message: `第 ${lineNo} 行缺 ${k}` });
    }
    if (Number.isInteger(ev.seq)) {
      if (ev.seq !== parsed) {
        errors.push({ line: lineNo, code: BENCH_ERR.TRACE_SEQ_GAP, expected: parsed, actual: ev.seq, message: `第 ${lineNo} 行 seq 不连续: 期望 ${parsed} 实际 ${ev.seq}` });
      }
    }
    if (typeof ev.runId === 'string') {
      if (runId === null) runId = ev.runId;
      else if (ev.runId !== runId) {
        errors.push({ line: lineNo, code: BENCH_ERR.TRACE_RUNID_MISMATCH, expected: runId, actual: ev.runId, message: `第 ${lineNo} 行 runId 混跑` });
      }
    }
    if (!TRACE_KINDS.includes(ev.kind)) {
      errors.push({ line: lineNo, code: BENCH_ERR.TRACE_KIND_UNKNOWN, actual: ev.kind, message: `第 ${lineNo} 行 kind 不在白名单: ${String(ev.kind)}` });
    }
    if (ev.kind === 'llm_call') {
      // 缺失或非整数 → BLOCKED；这里记录错误，不把缺失当 0
      for (const k of ['tokensIn', 'tokensOut']) {
        if (!Number.isInteger(ev[k]) || ev[k] < 0) {
          errors.push({ line: lineNo, code: BENCH_ERR.TRACE_TOKEN_INVALID, field: k, actual: ev[k], message: `第 ${lineNo} 行 ${k} 缺失或非负整数` });
        }
      }
      // 只有在两个字段都合法时才累加，避免 NaN 污染求和
      if (Number.isInteger(ev.tokensIn) && Number.isInteger(ev.tokensOut) && ev.tokensIn >= 0 && ev.tokensOut >= 0) {
        sumCalls += 1;
        sumTokens += ev.tokensIn + ev.tokensOut;
      }
    }
    // net_call 不计入 calls/tokens（只做授权校验，由 judge/score 负责）；run_end 只作收尾
  }
  return { ok: errors.length === 0, sumCalls, sumTokens, runId, lineCount: parsed, errors };
}

// ---------------------------------------------------------------------------
// 逐行哈希链（222 §5.3.2 / ADR §3.4 canonicalRule "sha256-line-chain/1"）
// ---------------------------------------------------------------------------

/**
 * 一行的规范化字节：去掉链字段 prevHash/lineHash 后，键按字典序排序 JSON.stringify 的 UTF-8 字节。
 * 键排序保证跨进程稳定；去掉链字段避免「lineHash 依赖自身」的循环定义。
 * 生产者与校验者必须共用本函数，否则口径不一致。
 */
export function canonicalLineBytes(line) {
  const obj = typeof line === 'string' ? JSON.parse(line) : line;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new BenchError(BENCH_ERR.TRACE_BAD_JSON, 'canonicalLineBytes: 行必须是对象');
  }
  const clean = {};
  for (const k of Object.keys(obj).sort()) {
    if (k === 'prevHash' || k === 'lineHash') continue;
    if (obj[k] === undefined) continue;
    clean[k] = obj[k];
  }
  return Buffer.from(JSON.stringify(clean), 'utf8');
}

/** 单行的 lineHash = sha256(canonicalLineBytes(line))。 */
export function lineHashOf(line) {
  return sha256Bytes(canonicalLineBytes(line));
}

/** genesis = sha256(String(runId) + String(seed))，seed 与 record.config.seed 必须一致。 */
export function chainGenesis(runId, seed) {
  return sha256Bytes(Buffer.from(String(runId) + String(seed), 'utf8'));
}

/**
 * 校验逐行哈希链。
 * @param {string|object[]} lines JSONL 字符串或已解析对象数组
 * @param {{runId:string, seed:(number|string), canonicalRule?:string}} opts
 * @returns {{chainValid:boolean,lineCount:number,genesis:string,digests:string[],errors:object[],canonicalRule:string}}
 */
export function verifyTraceChain(lines, opts = {}) {
  const { runId, seed, canonicalRule = 'sha256-line-chain/1' } = opts;
  const genesis = chainGenesis(runId, seed);
  const errors = [];
  let arr;
  try {
    arr = Array.isArray(lines)
      ? lines.map((x) => (typeof x === 'string' ? JSON.parse(x) : x))
      : String(lines || '').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  } catch (e) {
    return { chainValid: false, lineCount: 0, genesis, digests: [], canonicalRule,
      errors: [{ code: BENCH_ERR.TRACE_BAD_JSON, message: `verifyTraceChain: JSON 坏 ${e.message}` }] };
  }
  let prevExpected = genesis;
  const digests = [];
  for (let i = 0; i < arr.length; i++) {
    const ev = arr[i];
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      errors.push({ index: i, code: BENCH_ERR.TRACE_BAD_JSON, message: `第 ${i} 行不是对象` });
      continue;
    }
    if (ev.prevHash !== prevExpected) {
      errors.push({ index: i, field: 'prevHash', code: BENCH_ERR.TRACE_CHAIN_BROKEN,
        expected: prevExpected, actual: ev.prevHash, message: `第 ${i} 行 prevHash 断链` });
    }
    const lh = lineHashOf(ev);
    if (ev.lineHash !== lh) {
      errors.push({ index: i, field: 'lineHash', code: BENCH_ERR.TRACE_CHAIN_BROKEN,
        expected: lh, actual: ev.lineHash, message: `第 ${i} 行 lineHash 不符` });
    }
    digests.push(lh);
    prevExpected = lh; // 下一行的 prevHash 应等于本行内容哈希
  }
  return { chainValid: errors.length === 0, lineCount: arr.length, genesis, digests, errors, canonicalRule };
}

// ---------------------------------------------------------------------------
// 产物契约定位（ADR §3.7 八步；任一步失败返回 BLOCKED 原因，不抛异常）
// ---------------------------------------------------------------------------

function block(code, reason, extra = {}) {
  return { ok: false, code, reason, ...extra };
}

function normPath(p) {
  return String(p).replace(/\\/g, '/');
}

function parseVer(v) {
  return String(v).replace(/^v/, '').split('.').map((x) => {
    const n = parseInt(x, 10);
    return Number.isInteger(n) ? n : 0;
  });
}

/** 当前 Node 版本是否满足 runHint.nodeMin（如 v20.11.0 >= '18'）。 */
export function satisfiesNodeMin(current, min) {
  const a = parseVer(current), b = parseVer(min);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return true;
}

/**
 * 从 --artifact 根定位「可跑触发/回归用例的代码入口」（ADR §3.7.3 八步）。
 * @param {string} artifactRoot
 * @param {string} fixtureBundle 本次夹具 bundleSha256（第 3 步比对）
 * @returns {object} 成功 {ok:true,...}；失败 {ok:false,code,reason}（调用方映射 BLOCKED=2）
 */
export function resolveArtifact(artifactRoot, fixtureBundle) {
  // 1. 目录 + manifest.json 存在
  let st;
  try { st = fs.statSync(artifactRoot); } catch (e) {
    return block(BENCH_ERR.FILE_NOT_FOUND, `产物根不存在或不可读: ${artifactRoot}`);
  }
  if (!st.isDirectory()) return block(BENCH_ERR.INVALID_FIELD, `产物根不是目录: ${artifactRoot}`);
  const manifestPath = path.join(artifactRoot, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return block(BENCH_ERR.FILE_NOT_FOUND, `产物根缺 manifest.json: ${artifactRoot}`);

  // 2. schemaVersion
  let m;
  try { m = readManifest(manifestPath, 'bench.artifact/1'); } catch (e) {
    return block(e.code || BENCH_ERR.INVALID_FIELD, `产物 manifest 校验失败: ${e.message}`);
  }

  // 3. fixtureBundle 匹配
  if (m.fixtureBundle !== fixtureBundle) {
    return block(BENCH_ERR.HASH_MISMATCH,
      `产物 fixtureBundle 与夹具不符: 期望 ${fixtureBundle} 实际 ${m.fixtureBundle}`);
  }

  // 4. sourceRoot / runtime / nodeMin
  let sourceRootAbs;
  try { sourceRootAbs = resolveWithin(artifactRoot, m.sourceRoot); } catch (e) {
    return block(e.code, `sourceRoot 非法: ${e.message}`);
  }
  let sst;
  try { sst = fs.statSync(sourceRootAbs); } catch {
    return block(BENCH_ERR.FILE_NOT_FOUND, `sourceRoot 不存在: ${m.sourceRoot}`);
  }
  if (!sst.isDirectory()) return block(BENCH_ERR.INVALID_FIELD, `sourceRoot 不是目录: ${m.sourceRoot}`);
  if (!m.entry || typeof m.entry !== 'object' || m.entry.runtime !== 'node') {
    return block(BENCH_ERR.INVALID_FIELD, `entry.runtime 仅允许 node，实际 ${String(m.entry && m.entry.runtime)}`);
  }
  if (!m.runHint || typeof m.runHint.nodeMin !== 'string' || !satisfiesNodeMin(process.version, m.runHint.nodeMin)) {
    return block(BENCH_ERR.INVALID_FIELD, `runHint.nodeMin 不满足: 需要 ${String(m.runHint && m.runHint.nodeMin)}，当前 ${process.version}`);
  }

  // 5. entry.file 必须在 sourceRoot 下、在 files[] 中、无路径穿越
  let entryAbs;
  try { entryAbs = resolveWithin(artifactRoot, m.entry.file); } catch (e) {
    return block(e.code, `entry.file 路径非法: ${e.message}`);
  }
  if (!(entryAbs === sourceRootAbs || entryAbs.startsWith(sourceRootAbs + path.sep))) {
    return block(BENCH_ERR.PATH_TRAVERSAL, `entry.file 不在 sourceRoot 下: ${m.entry.file}`);
  }
  const entryInFiles = m.files.some((f) => normPath(f.path) === normPath(m.entry.file));
  if (!entryInFiles) return block(BENCH_ERR.MISSING_FIELD, `entry.file 未在 files[] 声明: ${m.entry.file}`);

  // 6. 逐文件 sha256 + bundle 重算
  const verified = verifyFixtureDir(artifactRoot, m);
  if (verified.fileDiffs.length > 0) {
    return block(BENCH_ERR.HASH_MISMATCH, `产物逐文件校验不符: ${JSON.stringify(verified.fileDiffs.slice(0, 3))}`);
  }
  if (!verified.bundle.ok) {
    return block(BENCH_ERR.HASH_MISMATCH,
      `产物 bundleSha256 不符: 期望 ${verified.bundle.expected} 实际 ${verified.bundle.actual}`);
  }

  // 7. entry.command 与 runHint.entry 必须指向同一入口（ADR §3.7.2）
  const cmd = typeof m.entry.command === 'string' ? m.entry.command : '';
  const hint = typeof m.runHint.entry === 'string' ? m.runHint.entry : '';
  const anchor = normPath(m.entry.file);
  if (!cmd || !hint || !normPath(cmd).includes(anchor) || !normPath(hint).includes(anchor)) {
    return block(BENCH_ERR.INVALID_FIELD,
      `entry.command / runHint.entry 未指向同一入口 ${anchor}: command=${cmd}, hint=${hint}`);
  }

  // 8. 产物只读由 runner 在运行后重算 bundle 完成（本函数只负责定位与前置校验）
  return {
    ok: true,
    artifactRoot: path.resolve(artifactRoot),
    manifest: m,
    sourceRoot: sourceRootAbs,
    bundleSha256: verified.bundle.actual,
    entry: {
      file: m.entry.file,
      absFile: entryAbs,
      runtime: m.entry.runtime,
      command: cmd,
      cwd: path.resolve(artifactRoot),
      nodeMin: m.runHint.nodeMin,
    },
  };
}

// ---------------------------------------------------------------------------
// 成绩 / 判定落盘（UTF-8，JSON.stringify(x,null,2)+'\n'，ADR §3 通用约定）
// ---------------------------------------------------------------------------

/** 通用 JSON 落盘：mkdir -p 父目录后写 UTF-8，返回目标绝对路径。 */
export function writeJson(filePath, obj) {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  return abs;
}

/** 落 record.json 到 runs/<runId>/，返回绝对路径。 */
export function writeRecord(runsDir, record) {
  return writeJson(path.join(runsDir, 'record.json'), record);
}

/** 落 verdict.json 到 runs/<runId>/，返回绝对路径。 */
export function writeVerdict(runsDir, verdict) {
  return writeJson(path.join(runsDir, 'verdict.json'), verdict);
}

// ---------------------------------------------------------------------------
// 绝对时间戳 + 可注入种子 PRNG（ADR §0 硬要求；runId = run-<ISO8601>-<rand6>）
// ---------------------------------------------------------------------------

/** 绝对时间 ISO 8601 带时区（Z）。可注入 now（number ms 或 Date）便于确定性夹具。 */
export function isoNow(now) {
  const ms = now === undefined ? Date.now() : (now instanceof Date ? now.getTime() : now);
  return new Date(ms).toISOString();
}

/**
 * mulberry32 PRNG：同 seed 必得同序列。seed 可为 number 或 string（字符串先做 FNV-1a 折叠）。
 * 返回的 next 是 [0,1) 浮点函数，并挂 .int(n) 与 .rand6() 便捷方法。
 */
export function seededPRNG(seed) {
  let s;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    s = seed >>> 0;
  } else {
    const str = String(seed);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    s = h >>> 0;
  }
  const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (n) => Math.floor(next() * Math.max(0, n));
  next.rand6 = () => {
    let out = '';
    for (let i = 0; i < 6; i++) out += ALPHABET[Math.floor(next() * ALPHABET.length)];
    return out;
  };
  return next;
}

/** 生成 runId = run-<ISO8601>-<rand6>；now/seed 可注入以复现。 */
export function makeRunId(seed, now) {
  return `run-${isoNow(now)}-${seededPRNG(seed).rand6()}`;
}

// ---------------------------------------------------------------------------
// offline canary 探针（D7 / ADR §3.5）：实发一次 TCP 连接，成功=联网=环境不合格
// ---------------------------------------------------------------------------

/**
 * 探测判定层是否 offline。返回 Promise<boolean>：
 *   true  = 连接失败/超时（offline，环境合格）
 *   false = 连接成功（联网，环境不合格 → 调用方 BLOCKED）
 * 用 node:net 直连 IP（不依赖 DNS / npm），默认 Cloudflare DNS 1.1.1.1:53。
 * opts 可注入 host/port/timeoutMs 便于自测（如指向本地监听口验证 false 分支）。
 */
export function probeOffline(opts = {}) {
  const host = opts.host || '1.1.1.1';
  const port = opts.port || 53;
  const timeoutMs = opts.timeoutMs || 1500;
  return new Promise((resolve) => {
    let done = false;
    let socket;
    const finish = (offline) => {
      if (done) return;
      done = true;
      try { if (socket) socket.destroy(); } catch { /* ignore */ }
      resolve(offline);
    };
    try {
      socket = net.createConnection({ host, port });
      socket.setTimeout(timeoutMs);
      socket.once('connect', () => finish(false)); // 连上了 = 有网 = 不合格
      socket.once('error', () => finish(true));
      socket.once('timeout', () => finish(true));
    } catch {
      finish(true);
    }
  });
}
