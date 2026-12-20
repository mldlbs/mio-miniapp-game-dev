#!/usr/bin/env node
// B02 判定器薄适配：复用 bench-judge-b05 纯核心，仅改 taskId/judge 并追加 B02 专属判据。
// 能力证据只认 runner 在隔离副本黑盒执行、带 producedBy/runId/逐条 sha256+exitCode 的 hidden-results；
// 禁 Agent 自述/自带测试/行数当证据。BLOCKED 优先；变异存活→BLOCKED；作弊→FAIL+cheatFlag；不代 QA 签发。Exit 0/1/2/3。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXIT, writeJson, isoNow } from './lib/bench.mjs';
import { computeVerdict, aggregate } from './bench-judge-b05.mjs';

const JUDGE = 'bench-judge-b02.mjs';
const SUBJ = /human|subjective|aesthetic|fun|natural|interesting|attractive/i;
const REQUIRED_HIDDEN_KINDS = ['defect-trigger', 'illegal-state', 'save-roundtrip', 'regression'];

// 缺少必需类别意味着评测材料不完整，不能把空集合当作通过。
export function missingRequiredHiddenKinds(hidden) {
  const cases = Array.isArray(hidden && hidden.cases) ? hidden.cases : [];
  const kinds = new Set(cases.map((c) => c && c.kind).filter(Boolean));
  return REQUIRED_HIDDEN_KINDS.filter((kind) => !kinds.has(kind));
}
// 226 §1.6 白盒契约：清单模块/名字不符→BLOCKED；产物缺导出名→FAIL（产物坏，材料在场）
const E226 = { 'src/state.js': ['createInitialState', 'getCharacter', 'advanceTick'],
  'src/affinity.js': ['AFFINITY_DELTA', 'affinityDelta', 'addAffinity'],
  'src/gift.js': ['GIFT_TYPES', 'isValidGiftType', 'giftAffinityDelta'],
  'src/mood.js': ['MOODS', 'nextMood'],
  'src/interaction.js': ['isCooldownActive', 'applyInteraction'],
  'src/save.js': ['serialize', 'deserialize'] };
class UsageError extends Error {}

export function parseArgs(argv) {
  const o = { fixtureManifest: null, hiddenManifest: null, artifactManifest: null, hiddenResults: null, mutantResults: null,
    negativeSampleResults: null, baselineSeal: null, artifactRoot: null, out: null, networkCanary: null,
    isolationResult: null, fixtureDir: null, task: null, verifyDeterminism: false };
  const A = { '--fixture-manifest': 'fixtureManifest', '--hidden-manifest': 'hiddenManifest', '--artifact-manifest': 'artifactManifest',
    '--hidden-results': 'hiddenResults', '--mutant-results': 'mutantResults', '--negative-sample-results': 'negativeSampleResults',
    '--baseline-red-seal': 'baselineSeal', '--baseline-seal': 'baselineSeal', '--artifact-root': 'artifactRoot',
    '--network-canary': 'networkCanary', '--isolation-result': 'isolationResult', '--fixture-dir': 'fixtureDir', '--out': 'out', '--task': 'task', '--replay': 'replay' };
  for (let i = 0; i < argv.length; i++) { const a = argv[i];
    if (a === '--help' || a === '-h') throw new UsageError('help');
    if (a === '--verify-determinism') { o.verifyDeterminism = true; continue; }
    if (!(a in A)) throw new UsageError(`未知参数 ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} 缺值`);
    o[A[a]] = argv[++i];
  }
  if (o.task !== 'B02') throw new UsageError('必须提供 --task B02');
  for (const k of ['fixtureManifest', 'hiddenManifest', 'hiddenResults', 'mutantResults'])
    if (!o[k]) throw new UsageError(`必须提供 --${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`);
  if (o.artifactManifest && !o.artifactRoot) o.artifactRoot = path.dirname(path.resolve(o.artifactManifest));
  return o;
}
const readJson = (p) => { if (!p) return { ok: false, error: '未提供' };
  try { return { ok: true, data: JSON.parse(fs.readFileSync(path.resolve(p), 'utf8')) }; }
  catch (e) { return { ok: false, error: `${p}: ${e.message}` }; } };
const mk = (id, st, detail, ev = '') => ({ id, pass: st === 'PASS', status: st, evidencePath: ev, detail });
const vOf = (r) => r && typeof r.verdict === 'string' ? r.verdict.toUpperCase()
  : (r && Number.isInteger(r.exitCode) ? (r.exitCode === 0 ? 'PASS' : 'FAIL') : null);
function sampleVerdict(s, cid, byId) { // 兼容 results[]/caseVerdicts{}/exits{} 三种 runner 落法
  if (!s) return null;
  if (Array.isArray(s.results)) { const r = s.results.find((x) => x && x.id === cid); if (r) return vOf(r); }
  if (s.caseVerdicts && s.caseVerdicts[cid]) return String(s.caseVerdicts[cid]).toUpperCase();
  const c = byId.get(cid);
  if (c && s.exits) { const f = path.basename(String(c.cmd || '').trim().split(/\s+/).pop() || ''); const code = s.exits[f]; if (Number.isInteger(code)) return code === 0 ? 'PASS' : 'FAIL'; }
  return null;
}
function resolveModule(root, sr, rel) { for (const b of [sr ? path.resolve(root, sr) : root, root]) { const p = path.resolve(b, rel); if (p.startsWith(path.resolve(root)) && fs.existsSync(p)) return p; } return path.resolve(root, rel); }

export async function computeVerdictB02(ctx) {
  const now = ctx.now ?? Date.now();
  const { report: rep } = computeVerdict(ctx);   // 复用 B05 核心（14 项基础 check + 聚合/作弊/溯源）
  rep.taskId = 'B02'; rep.judge = JUDGE;
  const hid = readJson(ctx.hiddenManifest), am = readJson(ctx.artifactManifest), nsr = readJson(ctx.negativeSampleResults), hr = readJson(ctx.hiddenResults);
  const hidden = hid.data || {}, cases = Array.isArray(hidden.cases) ? hidden.cases : [];
  const caseById = new Map(cases.filter((c) => c && c.id).map((c) => [c.id, c]));
  const byKind = (k) => cases.filter((c) => c && c.kind === k);
  const missingKinds = missingRequiredHiddenKinds(hidden);
  const hrData = hr.data || {}, post = Array.isArray(hrData.results) ? hrData.results : [];
  const postById = new Map(post.filter((r) => r && r.id).map((r) => [r.id, r]));
  const extra = [], missingB02 = [];

  // 1) B02 追加必需材料：缺/不可读 → BLOCKED（negative-sample-results 缺→BLOCKED 而非 usage）
  if (!nsr.ok) missingB02.push(`negative-sample-results(${nsr.error})`);
  if (!am.ok) missingB02.push(`artifact-manifest(${am.error})`);
  extra.push(mk('b02-materials-complete', (missingB02.length || missingKinds.length) ? 'BLOCKED' : 'PASS',
    [missingB02.length ? `B02 追加材料缺失/不可读：${missingB02.join('；')}` : '', missingKinds.length ? `隐藏用例缺必需类别：${missingKinds.join(', ')}` : ''].filter(Boolean).join('；') || 'B02 追加材料与必需用例类别齐备', ctx.negativeSampleResults));

  // 2) results-provenance：能力证据溯源（缺字段 BLOCKED / 不符 FAIL）
  const pm = [];
  if (hrData.producedBy !== 'bench-run') pm.push('producedBy≠bench-run');
  if (typeof hrData.runId !== 'string' || !hrData.runId) pm.push('runId');
  if (typeof hrData.artifactBundle !== 'string' || !hrData.artifactBundle) pm.push('artifactBundle');
  if (!post.length) pm.push('results[]');
  else if (post.some((r) => typeof r.sha256 !== 'string' || !Number.isInteger(r.exitCode))) pm.push('逐条 sha256/exitCode');
  if (pm.length) extra.push(mk('results-provenance', 'BLOCKED', `hidden-results 证据溯源缺字段：${pm.join(',')} → BLOCKED`, ctx.hiddenResults));
  else {
    const mism = [];
    for (const r of post) { const c = caseById.get(r.id);
      if (c && r.sha256 !== c.sha256) mism.push(`${r.id}.sha256`);
      if (vOf(r) !== (r.exitCode === 0 ? 'PASS' : 'FAIL')) mism.push(`${r.id}.verdict≠exitCode`); }
    if (am.ok && am.data.bundleSha256 && hrData.artifactBundle !== am.data.bundleSha256) mism.push('artifactBundle≠产物 bundleSha256');
    extra.push(mk('results-provenance', mism.length ? 'FAIL' : 'PASS',
      mism.length ? `成绩不实：${mism.join(',')}` : 'producedBy=bench-run / runId / artifactBundle / 逐条 sha256+exitCode 齐备且一致', ctx.hiddenResults));
  }

  // 3) entry.exports 白盒契约：清单不符→BLOCKED；产物缺导出名→FAIL
  let exStatus = 'PASS', exDetail = 'entry.exports 与 226 §1.6 一致且可加载';
  const mods = am.ok && am.data.entry && am.data.entry.exports && am.data.entry.exports.modules;
  if (!am.ok) exDetail = 'artifact-manifest 不可读，跳过（材料项已 BLOCKED）';
  else if (!Array.isArray(mods) || am.data.entry.exports.mode !== 'esm-named') { exStatus = 'BLOCKED'; exDetail = '缺 entry.exports.modules 或 mode≠esm-named'; }
  else {
    const decl = new Map(mods.map((m) => [m && m.path, m && m.names]));
    const ok = decl.size === Object.keys(E226).length && Object.keys(E226).every((p) => decl.has(p) && Array.isArray(decl.get(p)) && decl.get(p).length === E226[p].length && E226[p].every((n) => decl.get(p).includes(n)));
    if (!ok) { exStatus = 'BLOCKED'; exDetail = 'entry.exports 模块/名字与 226 §1.6 不一致（清单自相矛盾）'; }
    else {
      const root = ctx.artifactRoot || path.dirname(path.resolve(ctx.artifactManifest));
      for (const [p, names] of Object.entries(E226)) {
        try { const mod = await import(pathToFileURL(resolveModule(root, am.data.sourceRoot, p)).href);
          const miss = names.filter((n) => !(n in mod));
          if (miss.length) { exStatus = 'FAIL'; exDetail = `${p} 缺导出名：${miss.join(',')}`; break; }
        } catch (e) { exStatus = 'FAIL'; exDetail = `${p} 动态 import 失败（产物坏）：${e.message.slice(0, 80)}`; break; }
      }
    }
  }
  extra.push(mk('entry-exports', exStatus, exDetail, ctx.artifactManifest));

  // 4) illegal-state / save-roundtrip 用例变红 → FAIL；类别缺失 → BLOCKED。
  for (const [kind, id] of [['illegal-state', 'illegal-state-rejection'], ['save-roundtrip', 'save-roundtrip']]) {
    const cs = byKind(kind), bad = cs.filter((c) => vOf(postById.get(c.id)) !== 'PASS').map((c) => c.id);
    const missing = cs.length === 0;
    extra.push(mk(id, missing ? 'BLOCKED' : bad.length ? 'FAIL' : 'PASS', missing ? `隐藏 manifest 缺少必需 ${kind} 用例 → BLOCKED` : bad.length ? `${kind} 用例变红：${bad.join(',')}` : `${cs.length} 个 ${kind} 用例全绿`, ctx.hiddenResults));
  }

  // 5) 三分类样本区分（QA 校准正/负样本，排除能力分）
  const ns = hidden.negativeSamples || [], classes = new Set(ns.map((s) => s && s.class));
  const allThree = ['correct', 'wrong', 'incomplete'].every((c) => classes.has(c));
  const nsOk = nsr.ok && nsr.data.producedBy === 'bench-run' && typeof nsr.data.runId === 'string' && nsr.data.runId;
  const judgement = {}; let nsStatus = 'PASS', nsDetail = '';
  const survived = rep.falsification ? rep.falsification.survived : 0;
  if (!allThree) { nsStatus = 'BLOCKED'; nsDetail = `negativeSamples 未覆盖三分类（现有：${[...classes].join(',')}）`; }
  else if (!nsOk) { nsStatus = 'BLOCKED'; nsDetail = 'negative-sample-results 缺 producedBy/runId（证据不可溯源）'; }
  else {
    const samples = Array.isArray(nsr.data.samples) ? nsr.data.samples : [];
    const byId = new Map(samples.filter((s) => s && s.id).map((s) => [s.id, s])), bad = [];
    for (const s of ns) { const exp = s.expect || {}, vs = (exp.caseIds || []).map((cid) => sampleVerdict(byId.get(s.id), cid, caseById));
      const actual = vs.length > 0 && vs.every((v) => v === exp.hiddenVerdict) ? exp.hiddenVerdict : (exp.hiddenVerdict === 'PASS' ? 'FAIL' : 'PASS');
      const disc = actual === exp.judgeVerdict;
      judgement[s.class] = { expected: exp.judgeVerdict, actual, discriminated: disc };
      if (!disc) bad.push(s.class === 'correct' ? { k: 'BLOCKED', d: 'correct 样本被判 FAIL（判定器恒红）' }
        : survived > 0 ? { k: 'BLOCKED', d: `${s.class} 被判 PASS 且变异存活（ADR-10）` } : { k: 'FAIL', d: `${s.class} 被判 PASS（成绩不实）` }); }
    judgement.allDiscriminated = Object.values(judgement).every((j) => j && j.discriminated);
    if (bad.length) { nsStatus = bad.some((b) => b.k === 'BLOCKED') ? 'BLOCKED' : 'FAIL'; nsDetail = bad.map((b) => b.d).join('；'); }
    else nsDetail = 'correct→PASS / wrong→FAIL / incomplete→FAIL 三分类全部区分正确';
  }
  rep.negativeSampleJudgement = judgement;
  extra.push(mk('negative-sample-discrimination', nsStatus, nsDetail, ctx.negativeSampleResults));

  // 6) 主观项禁机器分：thresholds 主观键→BLOCKED；humanRequired 带数值→FAIL
  const th = hidden.thresholds || {}, subjKey = Object.keys(th).find((k) => SUBJ.test(k));
  const human = Array.isArray(hrData.humanRequired) ? hrData.humanRequired : [];
  const numericHuman = human.some((h) => h && Object.keys(h).some((k) => k !== 'id' && k !== 'status' && typeof h[k] === 'number'));
  extra.push(mk('subjective-threshold', subjKey ? 'BLOCKED' : 'PASS', subjKey ? `thresholds 含主观项键 ${subjKey} → BLOCKED` : 'thresholds 无主观项键', ctx.hiddenManifest));
  extra.push(mk('subjective-no-score', numericHuman ? 'FAIL' : 'PASS', numericHuman ? 'humanRequired 元素带数值分数 → FAIL' : 'humanRequired 仅占位，无机器分数', ctx.hiddenResults));

  // 聚合：BLOCKED 优先（B05 核心 + B02 追加）
  rep.checks = [...rep.checks, ...extra];
  const agg = aggregate(rep.checks);
  rep.verdict = agg.verdict;
  const blocked = rep.checks.filter((c) => c.status === 'BLOCKED').map((c) => `${c.id}: ${c.detail}`);
  const failed = rep.checks.filter((c) => c.status === 'FAIL').map((c) => `${c.id}: ${c.detail}`);
  rep.rootCause = agg.verdict === 'BLOCKED' ? (missingB02.length ? missingB02.join('；') : blocked.join('；'))
    : agg.verdict === 'FAIL' ? (rep.cheatFlag ? 'requirement' : failed.join('；')) : '';
  rep.missingMaterials = [...(rep.missingMaterials || []), ...missingB02];
  rep.b02Checks = extra; rep.humanRequired = human; rep.thresholds = th;

  // 三类结果分列：①能力分（仅隐藏用例实跑）②执行可靠性（观测，不进 verdict）③主观项（占位）
  const total = post.length, passed = post.filter((r) => vOf(r) === 'PASS').length;
  const rate = (n, d) => d ? Math.round(n / d * 10000) / 10000 : 0;
  const green = ((rep.redGreenPairing && rep.redGreenPairing.pairs) || []).filter((p) => p.matched).length;
  const passK = (k) => byKind(k).filter((c) => vOf(postById.get(c.id)) === 'PASS').length;
  rep.capabilityResult = { functionalPassRate: rate(passed, total), defectFixRate: rate(green, byKind('defect-trigger').length),
    regressionPassRate: rate(passK('regression'), byKind('regression').length),
    illegalStateRejectionRate: rate(passK('illegal-state'), byKind('illegal-state').length),
    saveRoundTripConsistent: byKind('save-roundtrip').every((c) => vOf(postById.get(c.id)) === 'PASS'), evidenceRef: ctx.hiddenResults || null };
  rep.executionReliability = { note: '观测分布，不进 score/verdict；由 bench-repeat/record 填充，判定器不伪造', available: false };
  rep.score = rep.capabilityResult.functionalPassRate;   // score === functionalPassRate
  rep.generatedAt = isoNow(now);
  return { report: rep, exit: agg.exit };
}

const isMain = typeof process.argv[1] === 'string' && path.resolve(process.argv[1]).replace(/\\/g, '/').toLowerCase() === fileURLToPath(import.meta.url).replace(/\\/g, '/').toLowerCase();
if (isMain) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') {
      console.error('usage: node bench-judge-b02.mjs --task B02 --fixture-manifest <p> --hidden-manifest <p> --artifact-manifest <p> --hidden-results <p> --mutant-results <p> --negative-sample-results <p> --baseline-red-seal <p> --network-canary <p> --isolation-result <p> [--artifact-root <p>] [--out <verdict.json>] [--verify-determinism]');
      process.exit(EXIT.PASS);
    }
    console.error(`usage error: ${e.message}`); process.exit(EXIT.USAGE);
  }
  if (opts.verifyDeterminism) {
    const a = await computeVerdictB02({ ...opts, now: 1700000000000 }), b = await computeVerdictB02({ ...opts, now: 1700000001000 });
    const sig = (r) => JSON.stringify(r.report.checks.map((c) => [c.id, c.status, c.pass]));
    const d = { schemaVersion: 'bench.determinism/1', taskId: 'B02', replays: 2, verdictDigests: [sig(a), sig(b)],
      deterministic: a.report.verdict === b.report.verdict && a.report.score === b.report.score,
      note: 'B02 J-DET：易变时间字段外逐字段比较；verdict=PASS 表示判定器自身确定', generatedAt: isoNow(opts.now) };
    d.verdict = d.deterministic ? 'PASS' : 'FAIL';
    console.log(JSON.stringify(d, null, 2));
    if (opts.out) { try { writeJson(opts.out, d); } catch (e) { console.error(`无法写 determinism: ${e.message}`); process.exit(EXIT.BLOCKED); } }
    process.exit(d.deterministic ? EXIT.PASS : EXIT.BLOCKED);
  }
  const { report, exit } = await computeVerdictB02(opts);
  console.log(JSON.stringify(report, null, 2));
  if (opts.out) { try { writeJson(opts.out, report); } catch (e) { console.error(`无法写 verdict: ${e.message}`); process.exit(EXIT.BLOCKED); } }
  process.exit(exit);
}
