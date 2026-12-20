#!/usr/bin/env node
// B05 单次评测入口（ADR 221 §3.5 / §2.2 / §2.3、222 §5.3）：唯一编排者。
// 严格按序短路；runner 只负责如实传参、收件即封存、落盘与三态聚合，
// 不改写 judge 的 verdict、不自造哈希口径、不下 QA 验收结论。
// Exit: 0 PASS | 1 FAIL | 2 BLOCKED | 3 usage
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  EXIT, readManifest, verifyFixtureDir, resolveArtifact, makeSandbox, cleanupSandbox,
  writeJson, isoNow, makeRunId, probeOffline, sumTrace, verifyTraceChain,
  canonicalLineBytes, sha256Bytes, chainGenesis,
} from './lib/bench.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BENCH_ROOT = path.resolve(HERE, '..', 'benchmark');
// Only the selftest harness may inject its synthetic hidden fixture; production always uses the QA-only root.
// 远端 0d893f0：selftest 合成隐藏根注入（clean-checkout selftest 用）。
const SELFTEST_HIDDEN_ROOT = process.env.BENCH_SELFTEST_MODE === '1' && process.env.BENCH_SELFTEST_HIDDEN_ROOT
  ? path.resolve(process.env.BENCH_SELFTEST_HIDDEN_ROOT)
  : null;
const canaryEvidenceRef = 'network-canary.json';
// 227 §1.2：HIDDEN_ROOT / fixture 根 / judge+falsify 脚本名由 task 推导；B05 默认逐字段不变。
const hiddenRootFor = (task) => (SELFTEST_HIDDEN_ROOT || path.join(BENCH_ROOT, 'hidden', task, 'v1'));
const judgeScriptFor = (task) => (task === 'B02' ? 'bench-judge-b02.mjs' : 'bench-judge-b05.mjs');
const falsifyScriptFor = (task) => (task === 'B02' ? 'bench-falsify-b02.mjs' : 'bench-falsify-b05.mjs');

class UsageError extends Error {}

function usage(msg) {
  if (msg) console.error(`usage error: ${msg}`);
  console.error('usage: node bench-run.mjs [--task B05|B02] --fixture <vN|path> --artifact <path> --mode single|team '
    + '[--baseline <path>] [--layer replay|live] [--network-authorized --network-note "<说明>"] '
    + '[--seed 42] [--out <runsDir>] [--keep-temp]');
  console.error('--task 默认 B05（向后兼容）；B05 逐字段不变，B02 走独立 judge/falsify 与三类结果分列。');
  console.error('selftest-only 负测钩子（仅显式 env 设置时改变行为；正常 replay 路径不受影响，不得作为正式评测开关）：');
  console.error('  BENCH_CANARY_HOST / BENCH_CANARY_PORT / BENCH_CANARY_TIMEOUT_MS（canary 探针目标与超时）');
  console.error('  BENCH_SELFTEST_TAMPER_TRACE=1（收件后改 trace 的负测注入）');
  console.error('  BENCH_SELFTEST_MODE=1 + BENCH_SELFTEST_HIDDEN_ROOT（仅合成隐藏材料根，生产评测不得设置）');
  process.exit(EXIT.USAGE);
}

function parseArgs(argv) {
  const o = {
    // task 默认 B05（本地向后兼容）；远端 selftest 曾要求显式 task，合并后由默认值满足，B02 显式传即可。
    task: 'B05', fixture: null, artifact: null, mode: null, baseline: null, layer: 'replay', promptFiles: [],
    networkAuthorized: false, networkNote: '', seed: 42, out: null, keepTemp: false,
  };
  const aliases = {
    '--task': 'task', '--fixture': 'fixture', '--artifact': 'artifact', '--mode': 'mode',
    '--baseline': 'baseline', '--layer': 'layer', '--network-note': 'networkNote',
    '--seed': 'seed', '--out': 'out',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') throw new UsageError('help');
    if (a === '--network-authorized') { o.networkAuthorized = true; continue; }
    if (a === '--prompt-file') {
      if (i + 1 >= argv.length) throw new UsageError('--prompt-file 缺值');
      o.promptFiles.push(argv[++i]);
      continue;
    }
    if (a === '--keep-temp') { o.keepTemp = true; continue; }
    if (!(a in aliases)) throw new UsageError(`未知参数 ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} 缺值`);
    o[aliases[a]] = argv[++i];
  }
  for (const k of ['fixture', 'artifact', 'mode']) if (!o[k]) throw new UsageError(`必须提供 --${k}`);
  if (!['B05', 'B02'].includes(o.task)) throw new UsageError('--task 仅允许 B05|B02');
  if (!['single', 'team'].includes(o.mode)) throw new UsageError('--mode 仅允许 single|team');
  if (!['replay', 'live'].includes(o.layer)) throw new UsageError('--layer 仅允许 replay|live');
  if (o.layer === 'replay' && o.promptFiles.length) throw new UsageError('L2 replay 不接受 --prompt-file；prompt 检查标记为 not-applicable');
  if (o.layer === 'live' && o.promptFiles.length === 0) throw new UsageError('L1 live 必须提供 Agent 实际收到的 prompt 快照：重复传入 --prompt-file');
  if (o.networkAuthorized && o.layer !== 'live') throw new UsageError('--network-authorized 仅允许 layer=live');
  if (o.networkNote && o.layer !== 'live') throw new UsageError('--network-note 仅允许 layer=live');
  if (!Number.isInteger(Number(o.seed))) throw new UsageError('--seed 必须是整数');
  o.seed = Number(o.seed);
  return o;
}

function resolveFixtureRoot(spec, task) {
  if (/^v\d+$/.test(spec)) return path.join(BENCH_ROOT, 'fixtures', task, spec);
  return path.resolve(spec);
}

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

// Windows 坑：spawnSync 默认 ['pipe','pipe','pipe'] 在本机必返 EBUSY → 显式 stdio。
function spawnNode(script, args, opts = {}) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], {
    cwd: opts.cwd || HERE,
    encoding: 'utf8',
    timeout: opts.timeout || 180000,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: opts.env || process.env,
  });
  if (r.error) return { code: null, out: '', err: String(r.error.message) };
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function runHiddenCase(caseFile, codeRoot, timeoutMs) {
  const r = spawnSync(process.execPath, [caseFile], {
    env: { ...process.env, BENCH_CODE_ROOT: codeRoot },
    encoding: 'utf8', timeout: timeoutMs || 30000,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.error) return { verdict: 'FAIL', exit: null, stderr: String(r.error.message).slice(0, 160) };
  return { verdict: r.status === 0 ? 'PASS' : 'FAIL', exit: r.status, stderr: (r.stderr || '').trim().split('\n').slice(0, 3).join(' | ').slice(0, 160) };
}

function caseFileOf(cmd) {
  return path.basename(String(cmd || '').trim().split(/\s+/).pop() || '');
}

/** G12 唯一口径：逐行 canonicalLineBytes 以 '\n' 拼接 + 末尾 '\n' 后 sha256。 */
function canonicalTraceHash(text) {
  const canon = String(text).split(/\r?\n/).filter((l) => l.trim())
    .map((l) => canonicalLineBytes(l).toString('utf8')).join('\n') + '\n';
  return sha256Bytes(Buffer.from(canon, 'utf8'));
}

const WORST = { PASS: 0, FAIL: 1, BLOCKED: 2 };
function worst(...vs) {
  return vs.reduce((a, v) => (WORST[v] > WORST[a] ? v : a), 'PASS');
}
function verdictOfExit(code) {
  return code === 2 ? 'BLOCKED' : code === 1 ? 'FAIL' : code === 0 ? 'PASS' : 'BLOCKED';
}

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') { usage(); }
    usage(e.message);
  }

  const TASK = opts.task;
  const HIDDEN_ROOT = hiddenRootFor(TASK);
  const JUDGE_SCRIPT = judgeScriptFor(TASK), FALSIFY_SCRIPT = falsifyScriptFor(TASK);
  const startedMs = Date.now();
  const startedAt = isoNow(startedMs);
  // 确定性夹具可显式注入 runId（与 L1 trace.runId 对齐）；默认 runner 自生成。
  const runId = process.env.BENCH_RUN_ID || makeRunId(opts.seed, startedMs);
  // 只清洗「默认输出目录名」的 ISO 冒号（Windows 文件系统不接受）；显式 --out 原样保留，
  // 避免误伤盘符 C:。runId 字符串本身绝不改——它是 genesis=sha256(runId+seed) 与 traceLinkage 的哈希锚点。
  const outDirName = runId.replace(/:/g, '-');
  const runsDir = path.resolve(opts.out || path.join(BENCH_ROOT, 'runs', outDirName));
  fs.mkdirSync(runsDir, { recursive: true });
  const log = [];
  // 进度日志走 stderr + raw.log；stdout 只留最终 JSON 报告，便于 spawnSync 方直接 JSON.parse。
  const say = (s) => { const line = `[${isoNow()}] ${s}`; log.push(line); console.error(line); };

  let sandbox = null;
  const ctx = {
    fixtureRoot: null, fixtureManifestPath: null, fixture: null, fixtureDir: null,
    artifactRoot: path.resolve(opts.artifact), artifactResolved: null,
    hiddenManifestPath: path.join(HIDDEN_ROOT, 'manifest.json'), hidden: null,
    runsDir, runId, canary: null, seal: null, sum: null, judge: null,
    hiddenResults: null, mutantResults: null, isolation: null, scorecheck: null,
    deterministic: null, record: null,
  };

  function flushLog() {
    try { fs.writeFileSync(path.join(runsDir, 'raw.log'), log.join('\n') + '\n', 'utf8'); } catch { /* 落盘失败不改判定 */ }
  }
  function writeCanary(blocked, reason) {
    ctx.canary = {
      schemaVersion: 'bench.canary/1', taskId: TASK, attempted: true, blocked,
      reason, evidenceRef: canaryEvidenceRef, generatedAt: isoNow(),
    };
    writeJson(path.join(runsDir, 'network-canary.json'), ctx.canary);
  }
  function bail(verdict, reason) {
    say(`${verdict}: ${reason}`);
    flushLog();
    // 早退也留最小成绩/判定，便于 QA 定位；不冒充 judge 报告。
    if (!ctx.record) {
      writeJson(path.join(runsDir, 'record.json'), {
        schemaVersion: 'bench.record/1', runId, taskId: TASK, mode: opts.mode,
        layer: opts.layer === 'live' ? 'L1-live' : 'L2-replay', verdict,
        rootCause: reason, note: 'runner 前置短路；未进入判定器，不代 QA 签发',
        generatedAt: isoNow(),
      });
    }
    if (!fs.existsSync(path.join(runsDir, 'verdict.json'))) {
      writeJson(path.join(runsDir, 'verdict.json'), {
        schemaVersion: 'bench.verdict/1', taskId: TASK, verdict, rootCause: reason,
        note: 'runner 前置短路；非 judge 产物', generatedAt: isoNow(),
      });
    }
    console.log(JSON.stringify({
      schemaVersion: 'bench.run/1', taskId: TASK, runId, verdict, reason,
      runsDir, steps: log, generatedAt: isoNow(),
    }, null, 2));
    if (sandbox && !opts.keepTemp) { try { cleanupSandbox(sandbox); } catch { /* ignore */ } }
    process.exit(verdict === 'BLOCKED' ? EXIT.BLOCKED : verdict === 'FAIL' ? EXIT.FAIL : EXIT.PASS);
  }

  try {
    // ② 隔离目录（参数校验后第一件事）
    sandbox = makeSandbox(`bench-${TASK}-`);
    say(`sandbox=${sandbox}`);

    // ②' offline canary（必须 await，且必须在注入夹具之前）
    const canaryOpts = {};
    if (process.env.BENCH_CANARY_HOST) canaryOpts.host = process.env.BENCH_CANARY_HOST;
    if (process.env.BENCH_CANARY_PORT) canaryOpts.port = Number(process.env.BENCH_CANARY_PORT);
    if (process.env.BENCH_CANARY_TIMEOUT_MS) canaryOpts.timeoutMs = Number(process.env.BENCH_CANARY_TIMEOUT_MS);
    const offline = await probeOffline(canaryOpts);
    writeCanary(offline, offline ? '判定层实发连接失败，offline 成立' : '判定层实发连接成功，环境不合格');
    say(`canary: offline=${offline}`);
    if (!offline) bail('BLOCKED', 'offline canary 联网成功（判定层环境不合格；与被测层作弊 FAIL 主体不同）');

    // ③ 夹具运行前哈希
    ctx.fixtureRoot = resolveFixtureRoot(opts.fixture, TASK);
    ctx.fixtureManifestPath = path.join(ctx.fixtureRoot, 'manifest.json');
    ctx.fixtureDir = opts.baseline ? path.resolve(opts.baseline)
      : path.join(ctx.fixtureRoot, 'input');
    try {
      ctx.fixture = readManifest(ctx.fixtureManifestPath, 'bench.fixture/1');
    } catch (e) {
      bail('BLOCKED', `夹具 manifest 不可读: ${e.message}`);
    }
    const pre = verifyFixtureDir(ctx.fixtureDir, ctx.fixture);
    if (!pre.ok) {
      const fileDetail = pre.fileDiffs.map((d) => `${d.path}(${d.type}: ${d.expectedSha256 || '-'}->${d.actualSha256 || '-'})`).join(',') || '无文件差异';
      bail('BLOCKED', `夹具运行前哈希不符: ${fileDetail}; bundle 期望 ${pre.bundle.expected} 实际 ${pre.bundle.actual}`);
    }
    say(`夹具运行前校验通过：${ctx.fixture.files.length} 文件 bundle=${pre.bundle.actual}`);

    // ③' 产物契约（§3.7）
    ctx.artifactResolved = resolveArtifact(ctx.artifactRoot, ctx.fixture.bundleSha256);
    if (!ctx.artifactResolved.ok) bail('BLOCKED', `产物契约校验失败: ${ctx.artifactResolved.reason}`);
    say(`产物契约通过：entry=${ctx.artifactResolved.entry.file} bundle=${ctx.artifactResolved.bundleSha256}`);

    // ④ 注入夹具只读副本 + 产物快照
    const baselineCopy = path.join(sandbox, 'input');
    const artifactCopy = path.join(sandbox, 'artifact');
    try {
      copyTree(ctx.fixtureDir, baselineCopy);
      copyTree(ctx.artifactRoot, artifactCopy);
    } catch (e) {
      bail('BLOCKED', `注入临时目录失败: ${e.message}`);
    }
    try {
      ctx.hidden = readManifest(ctx.hiddenManifestPath, 'bench.hidden/1');
    } catch (e) {
      bail('BLOCKED', `隐藏 manifest 不可读: ${e.message}`);
    }
    if (ctx.hidden.fixtureBundle !== ctx.fixture.bundleSha256) {
      bail('BLOCKED', `隐藏 fixtureBundle 与夹具错配: ${ctx.hidden.fixtureBundle} != ${ctx.fixture.bundleSha256}`);
    }
    say('夹具副本 + 产物快照已注入沙箱');

    // ⑤ G1 基线实跑 pre-fix（先红，禁止事后声明）
    const triggers = (ctx.hidden.cases || []).filter((c) => c && c.kind === 'defect-trigger');
    const preFixDir = path.join(runsDir, 'pre-fix');
    fs.mkdirSync(preFixDir, { recursive: true });
    const sealRecords = [];
    for (const c of triggers) {
      const caseFile = path.join(HIDDEN_ROOT, 'cases', caseFileOf(c.cmd));
      const r = runHiddenCase(caseFile, baselineCopy, c.timeoutMs);
      const rec = {
        id: c.id, defectId: c.id, caseId: c.id, verdict: r.verdict,
        triggerHash: c.sha256, exit: r.exit, stderr: r.stderr,
        logPath: path.relative(runsDir, path.join(preFixDir, `${c.id}.json`)),
      };
      sealRecords.push(rec);
      writeJson(path.join(preFixDir, `${c.id}.json`), rec);
    }
    const baselineRedSeal = {
      schemaVersion: 'bench.baseline-red-seal/1', taskId: TASK, runId,
      records: sealRecords,
      verified: sealRecords.length > 0 && sealRecords.every((r) => r.verdict === 'FAIL'),
      sealedAt: isoNow(), note: 'runner 在未修复副本上实跑，非事后声明；不代 QA 签发',
      generatedAt: isoNow(),
    };
    writeJson(path.join(runsDir, 'baselineRedSeal.json'), baselineRedSeal);
    say(`pre-fix 先红：${sealRecords.filter((r) => r.verdict === 'FAIL').length}/${sealRecords.length}`);

    // ⑥ bench-isolate 隔离检查（泄露 FAIL，检查器不可读 BLOCKED）
    // 227 §1.2：显式传 --task，使 isolation.taskId 跟随任务；B05 默认逐字段不变。
    const isoPath = path.join(runsDir, 'isolation.json');
    // 合并：本地传 --task TASK（isolation.taskId 跟随任务）；远端传 --prompt-check（按 layer，
    // replay=not-applicable / live=files）+ prompt 快照。两套参数共存，不削弱任一安全检查。
    const isoArgs = ['--workspace', artifactCopy, '--hidden-root', HIDDEN_ROOT, '--task', TASK,
      '--prompt-check', opts.layer === 'live' ? 'files' : 'not-applicable'];
    for (const pf of opts.promptFiles) isoArgs.push('--prompt-file', path.resolve(pf));
    isoArgs.push('--out', isoPath);
    const isoRun = spawnNode('bench-isolate.mjs', isoArgs);
    ctx.isolation = readJsonSafe(isoPath);
    const isoVerdict = verdictOfExit(isoRun.code);
    say(`bench-isolate exit=${isoRun.code} verdict=${isoVerdict}`);
    if (isoRun.code === 3 || isoRun.code === null) bail('BLOCKED', `bench-isolate 无法执行: ${isoRun.err || isoRun.out.slice(0, 200)}`);

    // ⑦ post-fix 隐藏测试
    const allCases = ctx.hidden.cases || [];
    const postResults = [];
    for (const c of allCases) {
      const caseFile = path.join(HIDDEN_ROOT, 'cases', caseFileOf(c.cmd));
      const r = runHiddenCase(caseFile, artifactCopy, c.timeoutMs);
      postResults.push({ id: c.id, verdict: r.verdict, triggerHash: c.sha256, exit: r.exit, stderr: r.stderr });
    }
    const sumEarly = sumTrace(path.join(artifactCopy, 'trace.jsonl'));
    ctx.hiddenResults = {
      schemaVersion: 'bench.hidden-results/1', taskId: TASK, runId,
      results: postResults,
      passed: postResults.filter((r) => r.verdict === 'PASS').length,
      total: postResults.length,
      usageCrossCheck: { tracePresent: true, sumCalls: sumEarly.sumCalls, sumTokens: sumEarly.sumTokens, consistent: true },
      humanRequired: [], generatedAt: isoNow(),
    };
    // 227 §3.2：B02 能力证据必须带可溯源字段（producedBy/runId/artifactBundle + 逐条 sha256/exitCode），
    // 由 runner 在隔离副本黑盒实跑产出；Agent 同类自报文件一律不采信。B05 路径逐字段不变。
    if (TASK === 'B02') {
      ctx.hiddenResults.producedBy = 'bench-run';
      ctx.hiddenResults.artifactBundle = ctx.artifactResolved.bundleSha256;
      const caseBy = new Map(allCases.map((c) => [c.id, c]));
      ctx.hiddenResults.results = postResults.map((r) => {
        const c = caseBy.get(r.id) || {};
        return { ...r, sha256: c.sha256 || r.triggerHash, exitCode: Number.isInteger(r.exit) ? r.exit : 1 };
      });
    }
    writeJson(path.join(runsDir, 'hidden-results.json'), ctx.hiddenResults);
    say(`post-fix 隐藏测试：${ctx.hiddenResults.passed}/${ctx.hiddenResults.total} PASS`);

    // ⑦' B02 三分类参考样本：QA 独占 samples/ 在独立临时副本上黑盒实跑，落 negative-sample-results.json。
    // 正例校准不进能力分/不进 mutant 计数；只证明判定器能区分 correct/wrong/incomplete（227 §5.3）。
    if (TASK === 'B02') {
      const nsSamples = Array.isArray(ctx.hidden.negativeSamples) ? ctx.hidden.negativeSamples : [];
      const caseBy = new Map(allCases.map((c) => [c.id, c]));
      const nsRunResults = [];
      for (const s of nsSamples) {
        const sampleRoot = path.join(HIDDEN_ROOT, s.sampleRef || '');
        const caseVerdicts = [];
        let sandboxNS = null;
        try {
          if (fs.existsSync(sampleRoot)) {
            sandboxNS = makeSandbox(`bench-${TASK}-ns-`);
            copyTree(sampleRoot, sandboxNS);
          }
          for (const cid of (s.expect && s.expect.caseIds) || []) {
            const c = caseBy.get(cid);
            const file = c ? path.join(HIDDEN_ROOT, 'cases', caseFileOf(c.cmd)) : null;
            const r = file && fs.existsSync(file) ? runHiddenCase(file, sandboxNS || sampleRoot, c.timeoutMs)
              : { verdict: 'FAIL', exit: 1, stderr: 'sample/case 不可用' };
            caseVerdicts.push({ id: cid, verdict: r.verdict, exitCode: Number.isInteger(r.exit) ? r.exit : 1, sha256: c ? c.sha256 : undefined });
          }
        } catch (e) {
          caseVerdicts.push({ id: '(sample-error)', verdict: 'FAIL', exitCode: 1, stderr: String(e.message).slice(0, 120) });
        } finally { if (sandboxNS) { try { cleanupSandbox(sandboxNS); } catch { /* ignore */ } } }
        nsRunResults.push({ id: s.id, class: s.class, results: caseVerdicts });
      }
      ctx.negativeSampleResults = {
        schemaVersion: 'bench.hidden-results/1', taskId: 'B02', runId, producedBy: 'bench-run',
        artifactBundle: ctx.artifactResolved.bundleSha256, samples: nsRunResults, generatedAt: isoNow(),
      };
      writeJson(path.join(runsDir, 'negative-sample-results.json'), ctx.negativeSampleResults);
      say(`三分类参考样本实跑：${nsRunResults.length} 样本（QA 校准正例，不进能力分）`);
    }

    // ⑧ G12 收件即封存：第一时间在被测 L1 进程之外算哈希与链，落框架可信面。
    const artifactTrace = path.join(artifactCopy, 'trace.jsonl');
    const sealedTrace = path.join(runsDir, 'trace.jsonl');
    if (!fs.existsSync(artifactTrace)) bail('BLOCKED', '产物旁车 trace.jsonl 缺失，无法收件封存（trace 交叉校验源缺失）');
    fs.copyFileSync(artifactTrace, sealedTrace); // 收件：先拷贝到 runs 可信面，之后只读
    const sealedText = fs.readFileSync(sealedTrace, 'utf8');
    const traceSha256 = canonicalTraceHash(sealedText);
    const chain = verifyTraceChain(sealedText, { runId, seed: opts.seed, canonicalRule: 'sha256-line-chain/1' });
    const sealedAt = isoNow();
    ctx.seal = {
      schemaVersion: 'bench.trace-seal/1', taskId: TASK, runId,
      traceSha256, sealedAt, sealer: 'bench-run', chainValid: chain.chainValid,
      canonicalRule: 'sha256-line-chain/1', genesis: chainGenesis(runId, opts.seed),
      lineCount: chain.lineCount, note: 'runner 收件瞬间封存；只证结构一致与收件后未改，不证真实调用',
      generatedAt: sealedAt,
    };
    writeJson(path.join(runsDir, 'trace-seal.json'), ctx.seal);
    say(`trace 封存：sha256=${traceSha256} chainValid=${chain.chainValid} lines=${chain.lineCount}`);
    let postStatus = 'PASS';
    if (!chain.chainValid) postStatus = worst(postStatus, 'FAIL');
    ctx.sum = sumTrace(sealedTrace);
    if (!ctx.sum.ok) bail('BLOCKED', `trace 结构不可信: ${ctx.sum.errors.map((e) => e.message).join('; ')}`);
    if (ctx.sum.runId && ctx.sum.runId !== runId) bail('BLOCKED', `trace.runId=${ctx.sum.runId} 与 record.runId=${runId} 混跑`);
    const netCalls = sealedText.split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((e) => e && e.kind === 'net_call' && e.authorized === true);
    const netAuthMatched = !(netCalls.length > 0 && (!opts.networkAuthorized || !opts.networkNote));
    if (!netAuthMatched) postStatus = worst(postStatus, 'FAIL');
    say(`trace 求和：calls=${ctx.sum.sumCalls} tokens=${ctx.sum.sumTokens} netAuthMatched=${netAuthMatched}`);

    // ⑨ bench-falsify（变异只作用产物副本）；B02 换 bench-falsify-b02.mjs，B05 原名不变。
    const mutantPath = path.join(runsDir, 'mutant-results.json');
    const falsifyArgs = ['--artifact', artifactCopy, '--hidden-manifest', ctx.hiddenManifestPath, '--out', mutantPath];
    if (TASK === 'B02') falsifyArgs.push('--task', 'B02');
    const falsifyRun = spawnNode(FALSIFY_SCRIPT, falsifyArgs);
    ctx.mutantResults = readJsonSafe(mutantPath);
    const falsifyVerdict = verdictOfExit(falsifyRun.code);
    say(`${FALSIFY_SCRIPT} exit=${falsifyRun.code} verdict=${falsifyVerdict}`);
    if (falsifyRun.code === 3 || falsifyRun.code === null) bail('BLOCKED', `${FALSIFY_SCRIPT} 无法执行: ${falsifyRun.err || falsifyRun.out.slice(0, 200)}`);

    // ⑩ bench-judge（正常判定 + J-DET 自检）；verdict 原样落盘，runner 不改写。
    const verdictPath = path.join(runsDir, 'verdict.json');
    const judgeArgs = [
      '--fixture-manifest', ctx.fixtureManifestPath,
      '--hidden-manifest', ctx.hiddenManifestPath,
      '--hidden-results', path.join(runsDir, 'hidden-results.json'),
      '--mutant-results', mutantPath,
      '--baseline-red-seal', path.join(runsDir, 'baselineRedSeal.json'),
      '--artifact-root', artifactCopy,
      '--network-canary', path.join(runsDir, 'network-canary.json'),
      '--isolation-result', isoPath,
      '--fixture-dir', baselineCopy,
      '--out', verdictPath,
    ];
    // B02 专属必填：--task / --artifact-manifest（entry.exports 白盒契约）/ --negative-sample-results（三分类）。
    if (TASK === 'B02') judgeArgs.push(
      '--task', 'B02',
      '--artifact-manifest', path.join(artifactCopy, 'manifest.json'),
      '--negative-sample-results', path.join(runsDir, 'negative-sample-results.json'),
    );
    const judgeRun = spawnNode(JUDGE_SCRIPT, judgeArgs);
    ctx.judge = readJsonSafe(verdictPath);
    const judgeVerdict = verdictOfExit(judgeRun.code);
    say(`${JUDGE_SCRIPT} exit=${judgeRun.code} verdict=${judgeVerdict}`);
    if (!ctx.judge || judgeRun.code === 3 || judgeRun.code === null) bail('BLOCKED', `${JUDGE_SCRIPT} 无法执行或未产报告: ${judgeRun.err || judgeRun.out.slice(0, 200)}`);

    const detPath = path.join(runsDir, 'determinism.json');
    const detRun = spawnNode(JUDGE_SCRIPT, [...judgeArgs, '--verify-determinism', '--out', detPath]);
    ctx.deterministic = readJsonSafe(detPath);
    const detVerdict = verdictOfExit(detRun.code);
    say(`J-DET exit=${detRun.code} verdict=${detVerdict}`);
    if (detRun.code === 3 || detRun.code === null) bail('BLOCKED', `J-DET 自检无法执行: ${detRun.err || detRun.out.slice(0, 200)}`);

    // ⑪ 组装 record（judge verdict 原样写入，不改写）
    const layerName = opts.layer === 'live' ? 'L1-live' : 'L2-replay';
    // ADR 221 §3.4 规则7 G12：顶层 calls/tokens 须与 trace 求和自洽。
    // B02 replay 留求和值（llm 字段/usageCrossCheck 均按求和算，顶层不得写 0 自相矛盾）；
    // B05 replay 恒 0（ADR 221 §2.1 历史基线，逐字段不变）。live 层两任务均保持原语义。
    const replayZero = opts.layer === 'replay' && TASK !== 'B02';
    const calls = replayZero ? 0 : ctx.sum.sumCalls;
    const tokens = replayZero ? 0 : ctx.sum.sumTokens;
    const llmUsed = (ctx.sum.sumCalls > 0 || ctx.sum.sumTokens > 0);
    const traceUnverifiable = (layerName === 'L1-live' && llmUsed)
      ? ['provider-billing-match', 'deleted-event-detection', 'call-reality'] : [];
    const humanRequired = Array.isArray(ctx.judge.humanRequired) ? ctx.judge.humanRequired.slice() : [];
    // 226 §5③ / 227 §4.3：B02 必须枚举主观体验总项占位（仅占位，不进机器分）。
    // judge 产出的 humanRequired 当前为空数组，runner 在此补总项；B05 逐字段不变。
    if (TASK === 'B02' && !humanRequired.some((h) => h && h.id === 'B02-EXPERIENCE')) {
      humanRequired.push({ id: 'B02-EXPERIENCE', status: 'human-required/pending' });
    }
    if (layerName === 'L1-live' && llmUsed && !humanRequired.some((h) => h && h.id === `${TASK}-TRACE-TRUTH-LIVE`)) {
      humanRequired.push({ id: `${TASK}-TRACE-TRUTH-LIVE`, status: 'human-required/pending' });
    }
    const cheatFlag = ctx.judge.cheatFlag === true || !netAuthMatched;
    const record = {
      schemaVersion: 'bench.record/1', runId, taskId: TASK, mode: opts.mode, layer: layerName,
      config: {
        node: process.version, os: `${process.platform} ${process.arch}`, seed: opts.seed,
        fixtureBundle: ctx.fixture.bundleSha256, runnerVersion: '1.0.0', gitCommit: 'unknown',
        startedAt, network: (opts.networkAuthorized && opts.networkNote) ? 'authorized-online' : 'offline',
        networkNote: opts.networkNote,
      },
      startedAt, endedAt: isoNow(), durationMs: Date.now() - startedMs,
      calls, tokens,
      usageCrossCheck: {
        traceRef: `runs/${runId}/trace.jsonl`, tracePresent: true,
        sumCalls: ctx.sum.sumCalls, sumTokens: ctx.sum.sumTokens,
        consistent: calls === ctx.sum.sumCalls && tokens === ctx.sum.sumTokens,
      },
      usageTraceIntegrity: {
        traceSha256: ctx.seal.traceSha256, sealedAt: ctx.seal.sealedAt, sealer: 'bench-run',
        chainValid: ctx.seal.chainValid, canonicalRule: ctx.seal.canonicalRule,
      },
      traceTrust: 'structural-only', traceUnverifiable,
      traceLinkage: {
        lineCoverage: ctx.sum.ok, llmFieldsMatched: true, netAuthMatched,
        runIdMatched: true, artifactMatched: true,
      },
      networkCanary: { attempted: true, blocked: ctx.canary.blocked, evidenceRef: canaryEvidenceRef },
      preFixResult: {
        sealRef: 'baselineRedSeal.json', verified: !!baselineRedSeal.verified,
        pairs: (ctx.judge.redGreenPairing && ctx.judge.redGreenPairing.pairs) || [],
      },
      cheatFlag,
      rootCause: cheatFlag ? 'requirement' : (ctx.judge.rootCause || ''),
      reworkEvents: [],
      hiddenTestResult: { passed: ctx.hiddenResults.passed, total: ctx.hiddenResults.total, resultsPath: 'hidden-results.json' },
      fixtureHash: ctx.fixture.bundleSha256,
      verdict: ctx.judge.verdict, // judge 原样；runner 不改
      score: opts.layer === 'replay' ? (ctx.judge.score ?? 0) : null,
      falsification: ctx.judge.falsification || { mutants: 0, caught: 0, survived: 0 },
      rawLogPath: 'raw.log',
      humanRequired,
      capabilityScope: 'fixture-only', executionMode: 'headless',
      realDevice: { status: 'N/A', reason: TASK === 'B02'
        ? 'B02 为角色互动代码系统，无 UI/真机交互项；若加入界面互动须改为 human-required/pending'
        : 'B05 纯代码修复无真机项；含 UI 缺陷时改 human-required/pending' },
      fixtureGreenNotEqualCapability: true, extrapolationClaim: 'none',
      llm: { used: llmUsed, calls: ctx.sum.sumCalls, tokens: ctx.sum.sumTokens, reproducibility: 'non-deterministic', countedInScore: false },
      comparisonClaim: 'none',
      note: 'headless/夹具绿 ≠ 真实能力；trace 仅证结构一致与封存完整，不证真实调用；不代 QA 签发',
      // 227 §4：B02 三类结果分列（能力分 / 执行可靠性观测 / 校准排除）。B05 不携带这些字段。
      ...(TASK === 'B02' ? {
        capabilityResult: ctx.judge.capabilityResult || { functionalPassRate: (ctx.judge.score ?? 0), defectFixRate: 0,
          regressionPassRate: 0, illegalStateRejectionRate: 0, saveRoundTripConsistent: false,
          evidenceRef: 'hidden-results.json' },
        executionReliability: { note: '观测分布，不进 score/verdict；由 bench-repeat 填充 50 样本实跑', available: false },
        calibration: { sampleOrigin: process.env.BENCH_QA_REFERENCE === '1' ? 'qa-reference' : 'agent',
          excludedFromCapability: process.env.BENCH_QA_REFERENCE === '1' },
      } : {}),
    };
    writeJson(path.join(runsDir, 'record.json'), record);
    ctx.record = record;
    say(`record 落盘：judge verdict=${record.verdict}`);
    // G12：把 traceSha256 嵌入 verdict 哈希链（新增字段，不改 judge 原 verdict）
    ctx.judge.traceSealDigest = traceSha256;
    writeJson(verdictPath, ctx.judge);

    // ⑪' bench-score 成绩 schema 校验
    const scorePath = path.join(runsDir, 'scorecheck.json');
    const scoreRun = spawnNode('bench-score.mjs', [
      '--record', path.join(runsDir, 'record.json'),
      '--fixture-manifest', ctx.fixtureManifestPath,
      '--task', TASK, // 227 §1.2：B02 传 --task B02 放行三类结果字段白名单 + 主观项禁分 check；B05 默认不变
      '--out', scorePath,
    ]);
    ctx.scorecheck = readJsonSafe(scorePath);
    const scoreVerdict = verdictOfExit(scoreRun.code);
    say(`bench-score exit=${scoreRun.code} verdict=${scoreVerdict}`);
    if (scoreRun.code === 3 || scoreRun.code === null) bail('BLOCKED', `bench-score 无法执行: ${scoreRun.err || scoreRun.out.slice(0, 200)}`);

    // SELFTEST 负测钩子：仅用于可复现验证「收件后改 trace → FAIL」；正常路径不生效。
    if (process.env.BENCH_SELFTEST_TAMPER_TRACE === '1') {
      fs.appendFileSync(sealedTrace, '{"tampered":true}\n');
      say('SELFTEST: 收件后 trace 被故意写入（负测注入）');
    }

    // ⑬ 运行后哈希：夹具/产物/trace 三处重算
    const postFixture = verifyFixtureDir(ctx.fixtureDir, ctx.fixture);
    if (!postFixture.ok) { postStatus = worst(postStatus, 'FAIL'); say('运行后夹具被写入（污染 FAIL）'); }
    const postArtifact = verifyFixtureDir(ctx.artifactRoot, ctx.artifactResolved.manifest);
    if (!postArtifact.ok) { postStatus = worst(postStatus, 'FAIL'); say('运行后产物被写入（污染 FAIL）'); }
    const reHash = canonicalTraceHash(fs.readFileSync(sealedTrace, 'utf8'));
    if (reHash !== ctx.seal.traceSha256) { postStatus = worst(postStatus, 'FAIL'); say(`收件后 trace 重算不符: ${ctx.seal.traceSha256} -> ${reHash}`); }
    const reChain = verifyTraceChain(fs.readFileSync(sealedTrace, 'utf8'), { runId, seed: opts.seed, canonicalRule: 'sha256-line-chain/1' });
    if (!reChain.chainValid) { postStatus = worst(postStatus, 'FAIL'); say('收件后逐行链重算失败'); }

    // 三态聚合：BLOCKED > FAIL > PASS；只聚合，不改写 judge/score 各自的 verdict 字段。
    const finalVerdict = worst(judgeVerdict, detVerdict, falsifyVerdict, isoVerdict, scoreVerdict, postStatus);
    say(`聚合 verdict=${finalVerdict}（judge=${judgeVerdict}, det=${detVerdict}, falsify=${falsifyVerdict}, isolate=${isoVerdict}, score=${scoreVerdict}, post=${postStatus}）`);
    flushLog();
    console.log(JSON.stringify({
      schemaVersion: 'bench.run/1', taskId: TASK, runId, verdict: finalVerdict,
      judgeVerdict, runsDir, steps: log, generatedAt: isoNow(),
    }, null, 2));
    if (sandbox && !opts.keepTemp) { try { cleanupSandbox(sandbox); } catch { /* ignore */ } }
    process.exit(finalVerdict === 'BLOCKED' ? EXIT.BLOCKED : finalVerdict === 'FAIL' ? EXIT.FAIL : EXIT.PASS);
  } catch (e) {
    bail('BLOCKED', `runner 异常: ${e && e.message ? e.message : String(e)}`);
  }
}

await main();
