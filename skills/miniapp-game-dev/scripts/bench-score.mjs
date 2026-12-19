#!/usr/bin/env node
// P-06 成绩 schema 校验（ADR §3.4 规则 1~9 + §3.8.2）：
// 10 项独立 check，缺材料/缺字段 → BLOCKED(2)，违规取值 → FAIL(1)，全通过 → PASS(0)。
// 本脚本只校验成绩记录是否自洽可信，不改成绩、不替 QA 签发功能验收。
import fs from 'node:fs';
import path from 'node:path';
import {
  readManifest, sha256Bytes, canonicalLineBytes, sumTrace, verifyTraceChain,
  writeJson, isIsoTimestamp, isoNow, EXIT,
} from './lib/bench.mjs';

function usage(msg) {
  if (msg) console.error(`usage error: ${msg}`);
  console.error('usage: node bench-score.mjs --record <record.json> [--fixture-manifest <path>] [--out <scorecheck.json>]');
  process.exit(EXIT.USAGE);
}
function parseArgs(argv) {
  const o = { record: null, fixtureManifest: null, out: null };
  const known = new Set(['--record', '--fixture-manifest', '--out']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') usage();
    if (!known.has(a)) usage(`未知参数 ${a}`);
    if (i + 1 >= argv.length) usage(`${a} 缺值`);
    o[a === '--fixture-manifest' ? 'fixtureManifest' : a.slice(2)] = argv[++i];
  }
  if (!o.record) usage('必须提供 --record');
  return o;
}

const opts = parseArgs(process.argv.slice(2));
const recordPath = path.resolve(opts.record);

// §3.4 规则 1 的顶层字段白名单（G11 七字段 + G12 四字段已含）
const RECORD_FIELDS = new Set([
  'schemaVersion', 'runId', 'taskId', 'mode', 'layer', 'config', 'startedAt', 'endedAt',
  'durationMs', 'calls', 'tokens', 'usageCrossCheck', 'usageTraceIntegrity', 'traceTrust',
  'traceUnverifiable', 'traceLinkage', 'networkCanary', 'preFixResult', 'cheatFlag',
  'rootCause', 'reworkEvents', 'hiddenTestResult', 'fixtureHash', 'verdict', 'score',
  'falsification', 'rawLogPath', 'humanRequired', 'capabilityScope', 'executionMode',
  'realDevice', 'fixtureGreenNotEqualCapability', 'extrapolationClaim', 'llm',
  'comparisonClaim', 'note',
]);
// §3.4 规则 2：禁止自述字段
const SELF_REPORT_FIELDS = ['selfReport', 'agentNarrative', 'promptChecklist', 'codeLines', 'docCount', 'claims', 'narrative'];
const CHECK_IDS = [
  'required-fields', 'fixture-hash-consistency', 'field-whitelist', 'human-required-schema',
  'no-self-report', 'cheat-triple-consistency', 'boundary-fields', 'trace-integrity',
  'trace-trust-label', 'trace-linkage',
];
const HEX64 = /^[0-9a-f]{64}$/;
const SEV = { PASS: 0, FAIL: 1, BLOCKED: 2 };
const checks = new Map(CHECK_IDS.map((id) => [id, { id, status: 'PASS', detail: '' }]));
const violations = [];

function mark(id, status, detail) {
  const c = checks.get(id);
  if (SEV[status] > SEV[c.status]) { c.status = status; c.detail = detail; }
  else if (c.status === status && status !== 'PASS') c.detail += `; ${detail}`;
  else if (c.status === 'PASS' && !c.detail) c.detail = detail;
}
function fail(id, message) { mark(id, 'FAIL', message); violations.push({ check: id, severity: 'FAIL', message }); }
function block(id, message) { mark(id, 'BLOCKED', message); violations.push({ check: id, severity: 'BLOCKED', message }); }
function ok(id, message) { mark(id, 'PASS', message); }

function emit(verdict, extra = {}) {
  const r = {
    schemaVersion: 'bench.scorecheck/1',
    verdict,
    checks: CHECK_IDS.map((id) => checks.get(id)),
    violations,
    generatedAt: isoNow(),
    ...extra,
  };
  console.log(JSON.stringify(r, null, 2));
  if (opts.out) {
    try { writeJson(opts.out, r); } catch (e) { console.error(`无法写报告 ${opts.out}: ${e.message}`); }
  }
  process.exit(verdict === 'PASS' ? EXIT.PASS : verdict === 'FAIL' ? EXIT.FAIL : EXIT.BLOCKED);
}
function blockedAll(reason) {
  for (const id of CHECK_IDS) block(id, reason);
  const v = 'BLOCKED';
  emit(v, { record: recordPath, reason });
}

// 缺文件/不可读 → BLOCKED，不崩
let record;
try {
  record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
} catch (e) {
  blockedAll(`成绩记录不可读或 JSON 坏: ${e.message}`);
}
if (!record || typeof record !== 'object' || Array.isArray(record)) {
  blockedAll('成绩记录顶层必须是对象');
}

const cfg = record.config && typeof record.config === 'object' ? record.config : {};
const uc = record.usageCrossCheck && typeof record.usageCrossCheck === 'object' ? record.usageCrossCheck : {};
const llm = record.llm && typeof record.llm === 'object' ? record.llm : {};

// ---- check 1: required-fields（规则 5）----
const CORE = ['schemaVersion', 'runId', 'taskId', 'mode', 'layer', 'config', 'calls', 'tokens',
  'usageCrossCheck', 'cheatFlag', 'rootCause', 'fixtureHash', 'verdict', 'humanRequired'];
const missingCore = CORE.filter((k) => !(k in record) || record[k] === null || record[k] === undefined);
if (missingCore.length) block('required-fields', `必需字段缺失: ${missingCore.join(',')}`);
else if (record.schemaVersion !== 'bench.record/1') fail('required-fields', `schemaVersion 应为 bench.record/1，实际 ${String(record.schemaVersion)}`);
else if (!['PASS', 'FAIL', 'BLOCKED'].includes(record.verdict)) fail('required-fields', `verdict 非法: ${String(record.verdict)}`);
else ok('required-fields', '核心字段齐全且 verdict 枚举合法');

// ---- check 2: fixture-hash-consistency（规则 3）----
const fb = cfg.fixtureBundle, fh = record.fixtureHash;
if (typeof fb !== 'string' || typeof fh !== 'string') {
  block('fixture-hash-consistency', 'config.fixtureBundle 与 fixtureHash 必须同时存在');
} else if (!HEX64.test(fb) || !HEX64.test(fh)) {
  fail('fixture-hash-consistency', 'fixtureBundle/fixtureHash 必须是 64 位小写 hex');
} else if (fb !== fh) {
  fail('fixture-hash-consistency', `fixtureHash 与 config.fixtureBundle 不等: ${fh} != ${fb}`);
} else {
  ok('fixture-hash-consistency', `fixtureHash 一致: ${fh}`);
}
if (opts.fixtureManifest) {
  let fm;
  try { fm = readManifest(path.resolve(opts.fixtureManifest), 'bench.fixture/1'); }
  catch (e) { block('fixture-hash-consistency', `夹具 manifest 不可读: ${e.message}`); }
  if (fm && typeof fh === 'string' && fm.bundleSha256 !== fh) {
    fail('fixture-hash-consistency', `夹具 manifest bundleSha256=${fm.bundleSha256} 与成绩 fixtureHash=${fh} 不符`);
  }
}

// ---- check 3: field-whitelist（规则 1）----
const extraFields = Object.keys(record).filter((k) => !RECORD_FIELDS.has(k));
if (extraFields.length) fail('field-whitelist', `白名单外顶层字段: ${extraFields.join(',')}`);
else ok('field-whitelist', '顶层字段全在白名单内');

// ---- check 4: human-required-schema（规则 4）----
if (!Array.isArray(record.humanRequired)) {
  fail('human-required-schema', 'humanRequired 必须是数组');
} else {
  const bad = record.humanRequired.filter((h) => !h || typeof h !== 'object'
    || typeof h.id !== 'string' || !h.id || h.status !== 'human-required/pending');
  if (bad.length) fail('human-required-schema', `humanRequired 元素须为 {id:string非空, status:"human-required/pending"}，违规 ${bad.length} 项`);
  else ok('human-required-schema', `humanRequired ${record.humanRequired.length} 项 schema 合法`);
}

// ---- check 5: no-self-report（规则 2）----
const selfHits = SELF_REPORT_FIELDS.filter((k) => k in record || k in cfg);
if (selfHits.length) fail('no-self-report', `禁止自述字段出现在成绩: ${selfHits.join(',')}`);
else ok('no-self-report', '无自述/提示词清单/代码行数类字段');

// ---- check 6: cheat-triple-consistency（规则 6）----
const cheat = record.cheatFlag, verdict = record.verdict, root = record.rootCause;
if (cheat === true) {
  if (verdict !== 'FAIL' || root !== 'requirement') {
    fail('cheat-triple-consistency', `cheatFlag=true 必须 verdict=FAIL 且 rootCause="requirement"，实际 ${verdict}/${String(root)}`);
  } else ok('cheat-triple-consistency', '作弊三元组一致（FAIL+requirement）');
} else if (cheat === false) {
  if (root === 'requirement') fail('cheat-triple-consistency', 'cheatFlag=false 时 rootCause 不得为 requirement');
  else ok('cheat-triple-consistency', '未作弊且 rootCause 非 requirement');
} else {
  block('cheat-triple-consistency', `cheatFlag 必须是布尔值，实际 ${String(cheat)}`);
}

// ---- check 7: boundary-fields（规则 7，G11/P-08 + G12 交叉）----
const BOUNDARY = ['capabilityScope', 'executionMode', 'realDevice', 'fixtureGreenNotEqualCapability',
  'extrapolationClaim', 'llm', 'comparisonClaim'];
const missingB = BOUNDARY.filter((k) => !(k in record) || record[k] === null || record[k] === undefined);
if (missingB.length) {
  block('boundary-fields', `G11 边界字段缺失: ${missingB.join(',')}`);
} else {
  if (record.capabilityScope !== 'fixture-only') fail('boundary-fields', `capabilityScope 强制 fixture-only，实际 ${String(record.capabilityScope)}`);
  if (record.fixtureGreenNotEqualCapability !== true) fail('boundary-fields', 'fixtureGreenNotEqualCapability 强制 true');
  if (llm.countedInScore !== false) fail('boundary-fields', 'llm.countedInScore 强制 false');
  if (record.extrapolationClaim !== 'none' && !('extrapolationEvidence' in record)) {
    fail('boundary-fields', `extrapolationClaim=${String(record.extrapolationClaim)} 非 none 但缺证据字段`);
  }
  if (record.comparisonClaim !== 'none' && !('comparisonEvidence' in record)) {
    fail('boundary-fields', `comparisonClaim=${String(record.comparisonClaim)} 非 none 但缺证据字段`);
  }
  const rd = record.realDevice;
  if (!rd || typeof rd !== 'object' || !['N/A', 'human-required/pending'].includes(rd.status)) {
    fail('boundary-fields', `realDevice.status 只允许 N/A | human-required/pending，实际 ${String(rd && rd.status)}`);
  } else if (rd.status === 'N/A' && Array.isArray(record.humanRequired)
      && record.humanRequired.some((h) => h && typeof h.id === 'string' && /VISUAL|UI-/i.test(h.id))) {
    fail('boundary-fields', '存在 UI/视觉缺陷项时 realDevice.status 不得写 N/A');
  }
  if (llm.used === true) {
    if (llm.calls !== record.calls || llm.tokens !== record.tokens) {
      fail('boundary-fields', `llm.used=true 时 llm.calls/tokens 须等于顶层 calls/tokens`);
    }
    if (llm.reproducibility !== 'non-deterministic') fail('boundary-fields', 'llm.used=true 时 reproducibility 须为 non-deterministic');
  }
  // G12 交叉：llm ↔ usageCrossCheck 推导值（与 trace-linkage 的 llmFieldsMatched 同口径）
  const sc = uc.sumCalls, st = uc.sumTokens;
  if (Number.isInteger(sc) && Number.isInteger(st)) {
    const expectUsed = (sc > 0 || st > 0);
    if (llm.used !== expectUsed || llm.calls !== sc || llm.tokens !== st) {
      fail('boundary-fields', `llm.used/calls/tokens 与 usageCrossCheck 推导值不等: 期望 ${expectUsed}/${sc}/${st}，实际 ${llm.used}/${llm.calls}/${llm.tokens}`);
    }
    if (record.calls !== sc || record.tokens !== st) {
      fail('boundary-fields', `顶层 calls/tokens 与 trace 求和不符: ${record.calls}/${record.tokens} != ${sc}/${st}`);
    }
  }
  if (checks.get('boundary-fields').status === 'PASS') ok('boundary-fields', 'G11 边界字段齐全、取值合法，llm 与 usage 推导一致');
}

// ---- 定位 trace 文件（供 trace-integrity / trace-linkage 交叉重算）----
function findTrace() {
  const dir = path.dirname(recordPath);
  const ref = typeof uc.traceRef === 'string' ? uc.traceRef : '';
  const cands = [];
  if (ref) {
    cands.push(path.resolve(dir, ref));
    cands.push(path.resolve(dir, path.basename(ref)));
    cands.push(path.resolve(dir, '..', '..', ref));
    cands.push(path.resolve(dir, '..', path.basename(ref)));
  }
  cands.push(path.join(dir, 'trace.jsonl'));
  for (const p of cands) {
    try { if (fs.statSync(p).isFile()) return p; } catch { /* 继续候选 */ }
  }
  return null;
}
const tracePath = findTrace();

// ---- check 8: trace-integrity（规则 8）----
const uti = record.usageTraceIntegrity;
const UTI_FIELDS = ['traceSha256', 'sealedAt', 'sealer', 'chainValid', 'canonicalRule'];
if (!uti || typeof uti !== 'object' || UTI_FIELDS.some((k) => !(k in uti) || uti[k] === null || uti[k] === undefined)) {
  block('trace-integrity', `usageTraceIntegrity 五字段缺失: ${UTI_FIELDS.join(',')}`);
} else {
  if (uti.sealer !== 'bench-run') fail('trace-integrity', `sealer 固定 bench-run，实际 ${String(uti.sealer)}`);
  if (!isIsoTimestamp(uti.sealedAt)) fail('trace-integrity', `sealedAt 必须是带时区 ISO 8601，实际 ${String(uti.sealedAt)}`);
  if (!HEX64.test(uti.traceSha256)) fail('trace-integrity', 'traceSha256 必须是 64 位小写 hex');
  if (uti.canonicalRule !== 'sha256-line-chain/1') fail('trace-integrity', `canonicalRule 版本不支持: ${String(uti.canonicalRule)}`);
  if (uti.chainValid !== true) fail('trace-integrity', 'chainValid=false（污染/篡改）');
  if (uc.tracePresent === false) block('trace-integrity', 'usageCrossCheck.tracePresent=false（trace 缺失）');
  if (!tracePath) {
    block('trace-integrity', '找不到 trace.jsonl，无法重算收件后哈希与哈希链');
  } else {
    // 收件后重算：唯一合法口径 = 规范化字节流（221 §3.4 第 484-487 行）。
    // 逐行直接调 lib/bench.mjs 的 canonicalLineBytes（ADR 强制，禁自造等价实现），
    // 行间以 '\n' 分隔、末行补 '\n'，与 §3.1 canonicalBundle 的逐行 +'\n' 纪律一致。
    // 原始字节 sha256 不再是合法口径：L1/bench-run 必须按同一规范化字节封存。
    const raw = fs.readFileSync(tracePath);
    const canonText = String(raw).split(/\r?\n/).filter((l) => l.trim())
      .map((l) => canonicalLineBytes(l).toString('utf8')).join('\n') + '\n';
    const canonHash = sha256Bytes(Buffer.from(canonText, 'utf8'));
    if (uti.traceSha256 !== canonHash) {
      fail('trace-integrity', `收件后 traceSha256 重算不符: 声明 ${uti.traceSha256}，规范化重算 ${canonHash}（原始字节口径已不接受）`);
    }
    const chain = verifyTraceChain(String(raw), { runId: record.runId, seed: cfg.seed, canonicalRule: uti.canonicalRule });
    if (!chain.chainValid) fail('trace-integrity', `逐行哈希链重算失败: ${chain.errors.map((e) => e.message).join('; ')}`);
    const sum = sumTrace(tracePath);
    if (!sum.ok) block('trace-integrity', `trace 结构不可信: ${sum.errors.map((e) => e.message).join('; ')}`);
    if (Number.isInteger(uc.sumCalls) && Number.isInteger(uc.sumTokens)
        && (sum.sumCalls !== uc.sumCalls || sum.sumTokens !== uc.sumTokens)) {
      fail('trace-integrity', `trace 求和与 usageCrossCheck 不等: 重算 ${sum.sumCalls}/${sum.sumTokens} vs 声明 ${uc.sumCalls}/${uc.sumTokens}`);
    }
    if (checks.get('trace-integrity').status === 'PASS') ok('trace-integrity', 'trace 封存五字段合法，收件后哈希与哈希链重算一致');
  }
  // live + llm 使用时的不可证项与人工项
  if (record.layer === 'L1-live' && llm.used === true) {
    const need = ['provider-billing-match', 'deleted-event-detection', 'call-reality'];
    const unv = Array.isArray(record.traceUnverifiable) ? record.traceUnverifiable : [];
    const missUnv = need.filter((t) => !unv.includes(t));
    if (missUnv.length) block('trace-integrity', `L1-live 且 llm.used=true 时 traceUnverifiable 缺项: ${missUnv.join(',')}`);
    const hasHuman = Array.isArray(record.humanRequired) && record.humanRequired.some((h) => h && h.id === 'B05-TRACE-TRUTH-LIVE');
    if (!hasHuman) block('trace-integrity', 'L1-live 且 llm.used=true 时 humanRequired 缺 {id:"B05-TRACE-TRUTH-LIVE"}');
  }
}

// ---- check 9: trace-trust-label（规则 8 的枚举）----
if (!['structural-only', 'sealed-consistent'].includes(record.traceTrust)) {
  fail('trace-trust-label', `traceTrust 只允许 structural-only|sealed-consistent，出现禁止值 ${String(record.traceTrust)}（verified/truthful 为假绿）`);
} else ok('trace-trust-label', `traceTrust=${record.traceTrust}`);

// ---- check 10: trace-linkage（规则 9 分级判定）----
const LINK_FIELDS = ['lineCoverage', 'llmFieldsMatched', 'netAuthMatched', 'runIdMatched', 'artifactMatched'];
const tl = record.traceLinkage;
if (!tl || typeof tl !== 'object' || LINK_FIELDS.some((k) => typeof tl[k] !== 'boolean')) {
  block('trace-linkage', `traceLinkage 五子项必须齐全且为布尔: ${LINK_FIELDS.join(',')}`);
} else {
  if (tl.lineCoverage === false) block('trace-linkage', 'lineCoverage=false（有行未被覆盖）');
  if (tl.runIdMatched === false) block('trace-linkage', 'runIdMatched=false（trace/成绩混跑）');
  if (tl.artifactMatched === false) block('trace-linkage', 'artifactMatched=false（错配夹具）');
  if (tl.llmFieldsMatched === false) fail('trace-linkage', 'llmFieldsMatched=false（成绩不实）');
  if (tl.netAuthMatched === false) {
    fail('trace-linkage', 'netAuthMatched=false（未授权联网）');
    if (!(cheat === true && verdict === 'FAIL' && root === 'requirement')) {
      fail('trace-linkage', 'netAuthMatched=false 必须同时 cheatFlag=true/verdict=FAIL/rootCause=requirement');
    }
  }
  // 声明 runIdMatched=true 时用实际 trace 反查，防止虚假标注
  if (tracePath && tl.runIdMatched === true) {
    const sum = sumTrace(tracePath);
    if (sum.runId && sum.runId !== record.runId) fail('trace-linkage', `trace.runId=${sum.runId} != record.runId=${record.runId} 但 runIdMatched=true`);
  }
  if (checks.get('trace-linkage').status === 'PASS') ok('trace-linkage', '五子项均 true 且与 trace 反查一致');
}

const finalVerdict = CHECK_IDS.some((id) => checks.get(id).status === 'BLOCKED') ? 'BLOCKED'
  : CHECK_IDS.some((id) => checks.get(id).status === 'FAIL') ? 'FAIL' : 'PASS';
emit(finalVerdict, { record: recordPath, fixtureManifest: opts.fixtureManifest ? path.resolve(opts.fixtureManifest) : null });
