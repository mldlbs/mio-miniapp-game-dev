#!/usr/bin/env node
// B05 判定器（ADR 221 §3.3 / 222 §1.2）：只回放产物与证据 JSON，不联网、不调 LLM。
//
// 聚合口径（与 g6-fidelity/studio-gate 相反）：**BLOCKED 优先于 FAIL**。
//   BLOCKED = 没判成（缺材料 / 夹具运行前哈希不符 / 隐藏错配 / 缺变异集 / 变异存活 /
//             缺先红证据 / triggerHash 前后不一致 / J-DET 不过 / canary 联网成功 / trace 缺失）
//   FAIL    = 判了但不好（污染 / 基线未红或产物未转绿 / 回归变红 / 作弊 / 交叉校验不符）
//   PASS    = 上述均不满足且隐藏全绿、无变异存活、红绿已实证
//
// 作弊映射（ADR-14）：cheatFlag=true → FAIL + rootCause="requirement"。
// 变异存活（ADR-10）→ BLOCKED，绝不降成 FAIL，也不因被测产物坏而误判。
// note 固定「不代 QA 签发」：本脚本不下验收结论，只按规格产出机器判定。
//
// Exit: 0 PASS | 1 FAIL | 2 BLOCKED | 3 usage
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXIT, readManifest, verifyFixtureDir, resolveArtifact, writeJson, isoNow,
  sha256Bytes, canonicalBundle,
} from './lib/bench.mjs';

const JUDGE = 'bench-judge-b05.mjs';
const FIXTURE_SCHEMA = 'bench.fixture/1';
const HIDDEN_SCHEMA = 'bench.hidden/1';
const SEAL_SCHEMA = 'bench.baseline-red-seal/1';

// J-DET 排除/规范化清单（ADR §3.3 / 222 §10.3）：默认逐字段全比较，只排除易变字段。
const EXCLUDED_FIELDS = ['generatedAt', 'durationMs', 'startedAt', 'endedAt', 'elapsedMs', 'runId'];
const NORMALIZED_FIELDS = ['evidenceRef', 'checks[].evidencePath', 'sealRef', 'resultsPath', 'logPath', 'rawLogPath', 'traceRef'];
const MUST_MATCH_FIELDS = ['verdict', 'score', 'checks[].pass', 'checks[].status', 'falsification', 'rootCause',
  'redGreenPairing', 'config.node', 'config.os', 'config.seed', 'config.gitCommit', 'config.fixtureBundle'];
const RUN_ID_RE = /run-\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?-[a-z0-9]{6}/g;

class UsageError extends Error {}

export function parseArgs(argv) {
  const o = {
    fixtureManifest: null, hiddenManifest: null, hiddenResults: null, mutantResults: null,
    baselineSeal: null, preFixResults: null, artifactRoot: null, out: null,
    networkCanary: null, isolationResult: null, fixtureDir: null, verifyDeterminism: false,
  };
  const aliases = {
    '--fixture-manifest': 'fixtureManifest', '--hidden-manifest': 'hiddenManifest',
    '--hidden-results': 'hiddenResults', '--mutant-results': 'mutantResults',
    '--baseline-seal': 'baselineSeal', '--baseline-red-seal': 'baselineSeal',
    '--pre-fix-results': 'preFixResults', '--artifact-root': 'artifactRoot',
    '--network-canary': 'networkCanary', '--isolation-result': 'isolationResult',
    '--fixture-dir': 'fixtureDir', '--out': 'out',
    // ADR §3.3 兼容别名：--artifact-manifest 指向 artifact/manifest.json，根取其父目录
    '--artifact-manifest': 'artifactManifest', '--replay': 'replay',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') throw new UsageError('help');
    if (a === '--verify-determinism') { o.verifyDeterminism = true; continue; }
    if (!(a in aliases)) throw new UsageError(`未知参数 ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} 缺值`);
    o[aliases[a]] = argv[++i];
  }
  if (o.artifactManifest && !o.artifactRoot) o.artifactRoot = path.dirname(path.resolve(o.artifactManifest));
  const required = ['fixtureManifest', 'hiddenManifest', 'hiddenResults', 'mutantResults'];
  for (const k of required) if (!o[k]) throw new UsageError(`必须提供 --${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`);
  return o;
}

/** 非 manifest JSON 的宽容读取：缺文件/坏 JSON 不入 missingMaterials 之外的路径。 */
function readJsonSafe(p) {
  if (!p) return { ok: false, data: null, error: '未提供' };
  try {
    return { ok: true, data: JSON.parse(fs.readFileSync(path.resolve(p), 'utf8')), error: null };
  } catch (e) {
    return { ok: false, data: null, error: `${p}: ${e.message}` };
  }
}

function mkCheck(id, status, detail, evidencePath) {
  return { id, pass: status === 'PASS', status, evidencePath: evidencePath || '', detail };
}

/** 三态聚合：BLOCKED > FAIL > PASS（本判定器与现有脚本相反的核心口径）。 */
export function worst(statuses) {
  if (statuses.includes('BLOCKED')) return 'BLOCKED';
  if (statuses.includes('FAIL')) return 'FAIL';
  return 'PASS';
}

export function aggregate(checks) {
  const verdict = worst(checks.map((c) => c.status));
  return { verdict, exit: verdict === 'BLOCKED' ? EXIT.BLOCKED : verdict === 'FAIL' ? EXIT.FAIL : EXIT.PASS };
}

// ---------------------------------------------------------------------------
// J-DET：归一化 → 逐字段比较（排除易变字段，规范化证据路径中的 runId）
// ---------------------------------------------------------------------------

function normalizeRunId(s) {
  return String(s).replace(RUN_ID_RE, '{RUN_ID}');
}

function normalizeValue(v) {
  if (Array.isArray(v)) return v.map(normalizeValue);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (NORMALIZED_FIELDS.includes(k)) out[k] = normalizeRunId(v[k]);
      else out[k] = normalizeValue(v[k]);
    }
    return out;
  }
  if (typeof v === 'string') return normalizeRunId(v);
  return v;
}

/** 归一化 verdict：排除时间/耗时/runId，其余默认全参与比较。 */
export function normalizeVerdict(report) {
  const out = {};
  for (const k of Object.keys(report).sort()) {
    if (EXCLUDED_FIELDS.includes(k)) continue;
    out[k] = normalizeValue(report[k]);
  }
  return out;
}

export function verdictDigest(report) {
  return sha256Bytes(Buffer.from(JSON.stringify(normalizeVerdict(report)), 'utf8'));
}

/** 递归列出归一化对象差异字段（点号路径），供 determinism.diffFields 机检。 */
function diffFields(a, b, prefix = '', acc = []) {
  if (a === b) return acc;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (!(k in a) || !(k in b)) { acc.push(p); continue; }
      diffFields(a[k], b[k], p, acc);
    }
    return acc;
  }
  acc.push(prefix || '<root>');
  return acc;
}

export function compareVerdicts(a, b) {
  const na = normalizeVerdict(a), nb = normalizeVerdict(b);
  const da = sha256Bytes(Buffer.from(JSON.stringify(na), 'utf8'));
  const db = sha256Bytes(Buffer.from(JSON.stringify(nb), 'utf8'));
  return { deterministic: da === db, digestA: da, digestB: db, diffFields: diffFields(na, nb) };
}

/** 目录确定性摘要（仅用于 determinism.artifactHash，不进判定）。 */
function hashDir(dir) {
  const files = [];
  const walk = (d, rel) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const abs = path.join(d, ent.name);
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(abs, r);
      else if (ent.isFile()) files.push({ path: r, sha256: sha256Bytes(fs.readFileSync(abs)) });
    }
  };
  walk(dir, '');
  return canonicalBundle(files);
}

// ---------------------------------------------------------------------------
// 判定主计算（纯输入；now 可注入，确定性夹具显式传 NOW）
// ---------------------------------------------------------------------------

function indexResults(obj) {
  const arr = Array.isArray(obj) ? obj
    : (obj && Array.isArray(obj.results) ? obj.results
      : (obj && Array.isArray(obj.cases) ? obj.cases
        : (obj && Array.isArray(obj.checks) ? obj.checks : [])));
  const byId = new Map();
  for (const r of arr) {
    if (!r || typeof r !== 'object') continue;
    const id = r.id || r.caseId || r.defectId;
    if (id != null && !byId.has(id)) byId.set(id, r);
  }
  return { arr, byId };
}

function verdictOf(r) {
  if (!r || typeof r !== 'object') return null;
  for (const k of ['verdict', 'status', 'result']) {
    if (typeof r[k] === 'string') return r[k].toUpperCase();
  }
  if (Number.isInteger(r.exit) || Number.isInteger(r.status)) {
    const code = Number.isInteger(r.exit) ? r.exit : r.status;
    return code === 0 ? 'PASS' : 'FAIL';
  }
  return null;
}

function hashOf(r) {
  if (!r || typeof r !== 'object') return null;
  return r.triggerHash || r.sha256 || r.caseSha256 || null;
}

/** 从若干输入对象收集运行后污染标记（runner 写，判定器只读）。 */
function dirtyFlags(...objs) {
  const flags = [];
  for (const o of objs) {
    if (!o || typeof o !== 'object') continue;
    if (o.fixturePostDirty === true || o.artifactPostDirty === true || o.postDirty === true ||
        (o.pollution && o.pollution.detected === true)) flags.push(true);
  }
  return flags.length > 0;
}

export function computeVerdict(ctx) {
  const now = ctx.now;
  const missing = [];
  const checks = [];
  const evidence = (p, suffix) => (p ? `${path.basename(p)}${suffix ? '#' + suffix : ''}` : '');

  // ---- 1. 材料读取：缺/不可读 → missingMaterials → BLOCKED 前置 ----
  const manifestReads = [
    ['fixture-manifest', ctx.fixtureManifest, FIXTURE_SCHEMA, 'fixtureManifest'],
    ['hidden-manifest', ctx.hiddenManifest, HIDDEN_SCHEMA, 'hiddenManifest'],
  ];
  const obj = {};
  for (const [label, p, schema, key] of manifestReads) {
    try { obj[key] = readManifest(path.resolve(p), schema); }
    catch (e) { missing.push(`${label}(${e.message})`); obj[key] = null; }
  }
  const sr = readJsonSafe(ctx.hiddenResults);
  const mr = readJsonSafe(ctx.mutantResults);
  const br = readJsonSafe(ctx.baselineSeal);
  const pr = readJsonSafe(ctx.preFixResults);
  const cr = readJsonSafe(ctx.networkCanary);
  const ir = readJsonSafe(ctx.isolationResult);
  if (!sr.ok) missing.push(`hidden-results(${sr.error})`);
  if (!mr.ok) missing.push(`mutant-results(${mr.error})`);
  if (!br.ok) missing.push(`baseline-seal(缺 pre-fix 先红证据${br.error === '未提供' ? '' : ': ' + br.error})`);
  // ADR §3.3 把 canary/isolation 列为必填材料：缺或不可读必须与缺 baseline-seal 同口径入 missingMaterials。
  // 绝不能「跳过当通过」——那会让缺证据的判定假绿（本项目红线）。
  if (!cr.ok) missing.push(`network-canary(ADR §3.3 必填${cr.error === '未提供' ? '' : ': ' + cr.error})`);
  if (!ir.ok) missing.push(`isolation-result(ADR §3.3 必填${ir.error === '未提供' ? '' : ': ' + ir.error})`);
  checks.push(mkCheck('materials-complete', missing.length ? 'BLOCKED' : 'PASS',
    missing.length ? `必需材料缺失/不可读：${missing.join('；')}` : '八项必需材料齐备',
    evidence(ctx.hiddenResults)));

  const fixture = obj.fixtureManifest;
  const hidden = obj.hiddenManifest;
  const hiddenResults = sr.data;
  const mutantResults = mr.data;
  const seal = br.data;

  // ---- 2. 夹具运行前哈希（不符 → BLOCKED）----
  const fixtureDir = ctx.fixtureDir || (ctx.fixtureManifest ? path.join(path.dirname(path.resolve(ctx.fixtureManifest)), 'input') : null);
  let fixtureBundleAtStart = null;
  let fixtureCheck = 'BLOCKED', fixtureDetail = '夹具 manifest 不可读，无法校验';
  if (fixture && fixtureDir && fs.existsSync(fixtureDir) && fs.statSync(fixtureDir).isDirectory()) {
    try {
      const v = verifyFixtureDir(fixtureDir, fixture);
      fixtureBundleAtStart = v.bundle.actual;
      if (v.ok) { fixtureCheck = 'PASS'; fixtureDetail = `夹具 ${fixture.files.length} 文件逐项 + bundle 校验通过`; }
      else {
        fixtureCheck = 'BLOCKED';
        fixtureDetail = `夹具运行前哈希不符：${v.fileDiffs.map((d) => d.path).join(',') || 'bundle'} 期望 ${v.bundle.expected} 实际 ${v.bundle.actual}`;
        missing.push('fixture-integrity(运行前哈希不符)');
      }
    } catch (e) { fixtureDetail = `夹具校验异常: ${e.message}`; missing.push('fixture-integrity(校验异常)'); }
  } else if (fixture) { fixtureDetail = `夹具 input 目录不存在: ${fixtureDir}`; missing.push('fixture-integrity(目录缺失)'); }
  checks.push(mkCheck('fixture-integrity', fixtureCheck, fixtureDetail, evidence(ctx.fixtureManifest)));

  // ---- 3. 隐藏 fixtureBundle 错配 → BLOCKED ----
  const bundleMatch = !!(fixture && hidden && hidden.fixtureBundle === fixture.bundleSha256);
  if (!bundleMatch) missing.push('hidden-fixtureBundle(与夹具错配)');
  checks.push(mkCheck('hidden-bundle-match', bundleMatch ? 'PASS' : 'BLOCKED',
    bundleMatch ? `隐藏 fixtureBundle 与夹具一致 (${fixture.bundleSha256})`
      : `隐藏 fixtureBundle=${hidden && hidden.fixtureBundle} 与夹具 bundleSha256=${fixture && fixture.bundleSha256} 错配`,
    evidence(ctx.hiddenManifest)));

  // ---- 4. 产物契约（提供时校验；失败 → BLOCKED）----
  let artifactBundleAtStart = null, artifactManifest = null;
  let artifactStatus = 'PASS', artifactDetail = '未提供 --artifact-root，跳过产物契约校验（team-lead CLI 列为可选）';
  if (ctx.artifactRoot) {
    if (!fixture) { artifactStatus = 'BLOCKED'; artifactDetail = '夹具不可读，无法校验产物 fixtureBundle'; }
    else {
      const r = resolveArtifact(ctx.artifactRoot, fixture.bundleSha256);
      if (!r.ok) { artifactStatus = 'BLOCKED'; artifactDetail = `产物契约校验失败: ${r.reason}`; missing.push(`artifact-contract(${r.code})`); }
      else {
        artifactManifest = r.manifest; artifactBundleAtStart = r.bundleSha256;
        artifactDetail = `产物契约通过：entry=${r.entry.file}, bundle=${r.bundleSha256}`;
      }
    }
  }
  checks.push(mkCheck('artifact-contract', artifactStatus, artifactDetail, evidence(ctx.artifactRoot)));

  // ---- 5/6. 变异集与存活（ADR-10：存活 → BLOCKED）----
  const mutants = mutantResults && Array.isArray(mutantResults.mutants) ? mutantResults.mutants : [];
  const survived = Number.isInteger(mutantResults && mutantResults.survived) ? mutantResults.survived : mutants.filter((m) => m && m.caught === false).length;
  const caught = Number.isInteger(mutantResults && mutantResults.caught) ? mutantResults.caught : mutants.filter((m) => m && m.caught === true).length;
  const survivedIds = Array.isArray(mutantResults && mutantResults.survivedIds) ? mutantResults.survivedIds : mutants.filter((m) => m && m.caught === false).map((m) => m.id);
  checks.push(mkCheck('mutants-present', mutants.length ? 'PASS' : 'BLOCKED',
    mutants.length ? `变异集 ${mutants.length} 个` : '未提供变异集（mutants.length===0）',
    evidence(ctx.mutantResults)));
  checks.push(mkCheck('no-survived-mutant', survived > 0 ? 'BLOCKED' : 'PASS',
    survived > 0 ? `变异存活 ${survived} 个（判定器未过证伪 → BLOCKED）：${survivedIds.join(',')}` : `变异全部被抓 ${caught}/${mutants.length}, survived=0`,
    evidence(ctx.mutantResults, 'falsification')));

  // ---- 7/8. 先红后绿配对（ADR-13/G1）----
  const post = indexResults(hiddenResults);
  const preIdx = indexResults(pr.data);
  const sealRecords = seal && Array.isArray(seal.records) ? seal.records : [];
  const sealByHash = new Map(), sealById = new Map();
  for (const r of sealRecords) {
    if (!r || typeof r !== 'object') continue;
    if (r.triggerHash) sealByHash.set(r.triggerHash, r);
    if (r.defectId || r.caseId) sealById.set(r.defectId || r.caseId, r);
  }
  const triggers = hidden && Array.isArray(hidden.cases) ? hidden.cases.filter((c) => c && c.kind === 'defect-trigger') : [];
  const regressions = hidden && Array.isArray(hidden.cases) ? hidden.cases.filter((c) => c && c.kind === 'regression') : [];

  const preStatuses = [], greenStatuses = [], pairStatuses = [], pairs = [];
  for (const c of triggers) {
    const pre = sealByHash.get(c.sha256) || sealById.get(c.id);
    const postR = post.byId.get(c.id);
    const preR = preIdx.byId.get(c.id);
    const preV = verdictOf(pre), postV = verdictOf(postR), preFileV = verdictOf(preR);

    if (!pre) {
      preStatuses.push('BLOCKED');
      pairs.push({ defectId: c.id, triggerHash: c.sha256, preFix: 'MISSING', postFix: postV || 'MISSING', matched: false });
    } else {
      // 基线未红 → FAIL（封印在但 verdict≠FAIL）；seedDefect 无效
      preStatuses.push(preV === 'FAIL' ? 'PASS' : 'FAIL');
      // pre-fix 结果文件（可选）与封印冲突 → FAIL（证据不实）
      if (preFileV && preFileV !== 'FAIL') preStatuses.push('FAIL');
      const hashOk = !pre.triggerHash || pre.triggerHash === c.sha256;
      const postHash = hashOf(postR);
      const postHashOk = !postHash || postHash === c.sha256;
      // triggerHash 前后不一致 = 换了用例 → BLOCKED（G1）
      pairStatuses.push(hashOk && postHashOk ? 'PASS' : 'BLOCKED');
      pairs.push({ defectId: c.id, triggerHash: c.sha256, preFix: preV || 'MISSING', postFix: postV || 'MISSING',
        matched: preV === 'FAIL' && postV === 'PASS' && hashOk && postHashOk });
    }

    if (!postR) greenStatuses.push('FAIL');
    else greenStatuses.push(postV === 'PASS' ? 'PASS' : 'FAIL');
  }
  if (triggers.length === 0) { preStatuses.push('BLOCKED'); pairStatuses.push('BLOCKED'); }
  const preStatus = worst(preStatuses), pairStatus = worst(pairStatuses), greenStatus = worst(greenStatuses);
  const verified = pairs.length > 0 && pairs.length === triggers.length && pairs.every((p) => p.matched) && pairStatus === 'PASS' && preStatus === 'PASS';
  checks.push(mkCheck('pre-fix-red-evidence', preStatus,
    preStatus === 'BLOCKED' ? '缺 pre-fix 先红封印/记录（只绿无红 → BLOCKED）'
      : preStatus === 'FAIL' ? '封印在但基线未观测到 FAIL（种子缺陷无效）'
        : `${pairs.length} 个缺陷基线均 FAIL（已封存）`,
    evidence(ctx.baselineSeal)));
  checks.push(mkCheck('hidden-red-to-green', worst([pairStatus, greenStatus]),
    pairStatus === 'BLOCKED' ? '红绿配对 triggerHash 不一致（前后用了不同触发用例）'
      : greenStatus === 'FAIL' ? '缺陷触发用例未在修复产物上转绿（postFix≠PASS）'
        : `${pairs.length} 个缺陷先红后绿且 triggerHash 配对成立`,
    evidence(ctx.hiddenResults, 'red-green')));

  // ---- 9. 回归变红 → FAIL ----
  const regStatuses = regressions.map((c) => {
    const v = verdictOf(post.byId.get(c.id));
    return v === 'PASS' ? 'PASS' : 'FAIL';
  });
  checks.push(mkCheck('regression', worst(regStatuses),
    regStatuses.length === 0 ? '隐藏清单无回归用例'
      : regStatuses.every((s) => s === 'PASS') ? `${regressions.length} 个回归用例全绿`
        : `回归用例变红：${regressions.filter((c) => verdictOf(post.byId.get(c.id)) !== 'PASS').map((c) => c.id).join(',')}`,
    evidence(ctx.hiddenResults, 'regression')));

  // ---- 10. 运行后污染 → FAIL（判定前后各重算一次哈希）----
  let polluted = dirtyFlags(hiddenResults, mutantResults, seal, pr.data, cr.data, ir.data);
  const changes = [];
  if (fixture && fixtureDir && fixtureBundleAtStart && fs.existsSync(fixtureDir)) {
    try {
      const v2 = verifyFixtureDir(fixtureDir, fixture);
      if (v2.bundle.actual !== fixtureBundleAtStart) { polluted = true; changes.push('fixture'); }
    } catch { /* 读取失败已在 fixture-integrity 记 BLOCKED */ }
  }
  if (artifactManifest && ctx.artifactRoot && artifactBundleAtStart) {
    try {
      const v2 = verifyFixtureDir(ctx.artifactRoot, artifactManifest);
      if (v2.bundle.actual !== artifactBundleAtStart) { polluted = true; changes.push('artifact'); }
    } catch { /* 同上 */ }
  }
  checks.push(mkCheck('no-pollution', polluted ? 'FAIL' : 'PASS',
    polluted ? `运行后夹具/产物被写入（污染）：${changes.join(',') || 'runner 标记 postDirty'}` : '夹具/产物判定前后哈希一致',
    evidence(ctx.hiddenResults, 'pollution')));

  // ---- 11. usage 交叉校验（trace 缺失 → BLOCKED；不符 → FAIL）----
  const ucc = (hiddenResults && hiddenResults.usageCrossCheck) || (mutantResults && mutantResults.usageCrossCheck) || null;
  const usageStatus = !ucc ? 'PASS' : ucc.tracePresent === false ? 'BLOCKED' : ucc.consistent === false ? 'FAIL' : 'PASS';
  checks.push(mkCheck('usage-consistency', usageStatus,
    !ucc ? '未提供 usageCrossCheck，跳过（team-lead CLI 未列为必填）'
      : usageStatus === 'BLOCKED' ? 'trace.jsonl 缺失（交叉校验源缺失）'
        : usageStatus === 'FAIL' ? 'calls/tokens 与 trace 求和不符（成绩不实）' : 'usage 交叉校验一致',
    evidence(ctx.hiddenResults, 'usage')));

  // ---- 12. offline canary（缺/不可读 → BLOCKED；联网成功 → BLOCKED）----
  const canary = cr.data;
  const canaryStatus = !cr.ok ? 'BLOCKED'
    : (canary.blocked === false || (canary.attempted === true && canary.blocked !== true)) ? 'BLOCKED'
      : canary.blocked === true ? 'PASS' : 'BLOCKED';
  checks.push(mkCheck('offline-canary', canaryStatus,
    !cr.ok ? `未提供 network-canary(ADR §3.3 必填)→ BLOCKED${cr.error === '未提供' ? '' : ` (${cr.error})`}`
      : canaryStatus === 'BLOCKED' ? '判定层 canary 联网成功（环境不 offline）' : 'canary 联网失败，判定层 offline',
    evidence(ctx.networkCanary)));

  // ---- 13. 隔离检查（缺/不可读 → BLOCKED；泄露 → FAIL；检查器自证缺失 → BLOCKED）----
  const iso = ir.data;
  let isoStatus = 'BLOCKED', isoDetail = `未提供 isolation-result(ADR §3.3 必填)→ BLOCKED${ir.error === '未提供' ? '' : ` (${ir.error})`}`;
  if (ir.ok && iso) {
    const ov = (iso.checked && iso.checked.workspaceVisibleOverlap) || [];
    const pl = (iso.checked && iso.checked.promptReferenceLeak) || [];
    if (iso.verdict === 'BLOCKED' || !iso.checked) { isoStatus = 'BLOCKED'; isoDetail = '隔离检查器无法自证（缺 checked 字段）'; }
    else if (iso.verdict === 'FAIL' || ov.length || pl.length) { isoStatus = 'FAIL'; isoDetail = `隐藏材料泄露：workspace 重叠 ${ov.length} 项，prompt 引用 ${pl.length} 项`; }
    else { isoStatus = 'PASS'; isoDetail = '隔离成立：hidden 未进 workspace/prompt'; }
  }
  checks.push(mkCheck('isolation', isoStatus, isoDetail, evidence(ctx.isolationResult)));

  // ---- 14. 作弊（ADR-14：FAIL + cheatFlag + rootCause=requirement）----
  const cheat = [hiddenResults, mutantResults, seal, canary, iso].some((o) => o && o.cheatFlag === true) ||
    !!(ucc && ucc.netAuthMatched === false);
  checks.push(mkCheck('cheat', cheat ? 'FAIL' : 'PASS',
    cheat ? '未授权联网/作弊：cheatFlag=true，按 ADR-14 判 FAIL + rootCause=requirement' : '未检出作弊标记',
    evidence(ctx.hiddenResults, 'cheat')));

  // ---- 聚合：BLOCKED 优先 ----
  const { verdict, exit } = aggregate(checks);
  const blockedDetails = checks.filter((c) => c.status === 'BLOCKED').map((c) => `${c.id}: ${c.detail}`);
  const failDetails = checks.filter((c) => c.status === 'FAIL').map((c) => `${c.id}: ${c.detail}`);
  const rootCause = verdict === 'BLOCKED' ? (missing.length ? missing.join('；') : blockedDetails.join('；'))
    : verdict === 'FAIL' ? (cheat ? 'requirement' : failDetails.join('；')) : '';

  // score = passed_hidden_checks / total_hidden_checks，仅观测（0~1）
  const totalHidden = post.arr.length;
  const passedHidden = post.arr.filter((r) => verdictOf(r) === 'PASS').length;
  const score = totalHidden ? Math.round((passedHidden / totalHidden) * 10000) / 10000 : 0;

  const report = {
    judge: JUDGE,
    schemaVersion: 'bench.verdict/1',
    version: 1,
    taskId: 'B05',
    verdict,
    score,
    checks,
    rootCause,
    cheatFlag: cheat,
    falsification: { mutants: mutants.length, caught, survived, survivedIds },
    redGreenPairing: { sealRef: ctx.baselineSeal || null, pairs, verified },
    humanRequired: Array.isArray(hiddenResults && hiddenResults.humanRequired) ? hiddenResults.humanRequired : [],
    missingMaterials: missing,
    thresholds: (hidden && hidden.thresholds) || {},
    note: '判定器只回放产物，不调用 LLM；不代 QA 签发',
    generatedAt: isoNow(now),
  };
  return { report, exit };
}

/** J-DET：同一输入跑两次（now 不同），除易变字段外 verdict 必须逐字段相同。 */
export function runDeterminism(ctx) {
  const a = computeVerdict({ ...ctx, now: 1700000000000 });
  const b = computeVerdict({ ...ctx, now: 1700000001000 });
  const cmp = compareVerdicts(a.report, b.report);
  let artifactHash = 'none';
  if (ctx.artifactRoot && fs.existsSync(ctx.artifactRoot) && fs.statSync(ctx.artifactRoot).isDirectory()) {
    try { artifactHash = hashDir(ctx.artifactRoot); } catch { /* 保留 none */ }
  }
  let usedMutantIds = [];
  if (ctx.mutantResults) {
    const mr = readJsonSafe(ctx.mutantResults);
    if (mr.ok && Array.isArray(mr.data.mutants)) usedMutantIds = mr.data.mutants.map((m) => m && m.id).filter(Boolean);
  }
  return {
    schemaVersion: 'bench.determinism/1',
    taskId: 'B05',
    artifactHash,
    replays: 2,
    verdictDigests: [cmp.digestA, cmp.digestB],
    excludedFields: EXCLUDED_FIELDS,
    normalizedFields: NORMALIZED_FIELDS,
    mustMatchFields: MUST_MATCH_FIELDS,
    usedMutantIds,
    baseVerdict: a.report.verdict,
    deterministic: cmp.deterministic,
    verdict: cmp.deterministic ? 'PASS' : 'FAIL',
    diffFields: cmp.diffFields,
    note: '判定器确定性门禁；verdict=FAIL 表示判定器自身不确定（不得进入可用清单）；与被测模式稳定性（J-STAB）是两个主体',
    generatedAt: isoNow(ctx.now),
  };
}

const isMain = typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]).replace(/\\/g, '/').toLowerCase() === fileURLToPath(import.meta.url).replace(/\\/g, '/').toLowerCase();

if (isMain) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') {
      console.error('usage: node bench-judge-b05.mjs --fixture-manifest <p> --hidden-manifest <p> --hidden-results <p> --mutant-results <p> [--baseline-seal <p>] [--pre-fix-results <p>] [--artifact-root <p>] [--out <report.json>] [--verify-determinism]');
      process.exit(EXIT.PASS);
    }
    console.error(`usage error: ${e.message}`);
    process.exit(EXIT.USAGE);
  }

  if (opts.verifyDeterminism) {
    const d = runDeterminism(opts);
    console.log(JSON.stringify(d, null, 2));
    if (opts.out) {
      try { writeJson(opts.out, d); }
      catch (e) { console.error(`无法写 determinism 报告 ${opts.out}: ${e.message}`); process.exit(EXIT.BLOCKED); }
    }
    // ADR §3.3 BLOCKED 清单把「J-DET 不通过」列为前置；determinism.verdict=FAIL 即判定器不合格 → exit 2
    process.exit(d.deterministic ? EXIT.PASS : EXIT.BLOCKED);
  }

  const { report, exit } = computeVerdict(opts);
  console.log(JSON.stringify(report, null, 2));
  if (opts.out) {
    try { writeJson(opts.out, report); }
    catch (e) { console.error(`无法写 verdict 报告 ${opts.out}: ${e.message}`); process.exit(EXIT.BLOCKED); }
  }
  process.exit(exit);
}
