#!/usr/bin/env node
// J-STAB 重复性入口（ADR 221 §3.6 / ADR-08）：调 bench-run N 次，汇总被测模式 verdict 分布。
// 主体拆分红线：本汇总 verdict 只有 PASS | UNSTABLE | BLOCKED，**绝不含 FAIL**。
// 某次成绩 verdict=FAIL 是被测产物在该样本的真实失败，只进 verdicts[]/failedSamples[]；
// 把它写成「判定器 FAIL」或与 J-DET（bench-judge --verify-determinism）混为一谈都是错的。
// Exit: 0 PASS(stable 达标) | 1 UNSTABLE(重复性是发现，非判定器 FAIL) | 2 BLOCKED | 3 usage
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXIT, makeRunId, seededPRNG, writeJson, isoNow, sha256Bytes } from './lib/bench.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BENCH_ROOT = path.resolve(HERE, '..', 'benchmark');
// D3：确定性 PRNG 生成至少 50 个互异候选种子；本轮执行前 N 个，并分别报告 pool 与 sample 数。
const SEED_POOL_SIZE = 50;
// 固定基准时刻让 runId 可复现；runId 仍由 lib 的 makeRunId（内含 seededPRNG）生成，不自造随机。
const DETERMINISTIC_TS = 1700000000000;

class UsageError extends Error {}

function usage(msg) {
  if (msg) console.error(`usage error: ${msg}`);
  console.error('usage: node bench-repeat.mjs --task B05|B02 --n <n> [--fixture <vN|path>] '
    + '[--artifact <path>] [--artifact <path2>] --mode single|team [--seed-base 42] [--seed-strategy seededPRNG-uint32-v1|seed-base-plus-index] [--out <repeatReport.json>]');
  console.error('注：--artifact 可重复或以逗号分隔，用于多 artifact 体现模式稳定性；'
    + '继承 bench-run 的 selftest-only env 钩子，正式评测不得依赖这些钩子。');
  console.error('B02 硬约束（227 §6）：--n>=50 且 seedPoolSize===seeds.length===n===samples.length；B05 仍为 --n>=3。');
  process.exit(EXIT.USAGE);
}

function parseArgs(argv) {
  const o = {
    task: 'B05', n: null, fixture: null, artifacts: [], mode: null, seedBase: 42, seedStrategy: 'seededPRNG-uint32-v1', out: null,
  };
  const aliases = {
    '--task': 'task', '--n': 'n', '--fixture': 'fixture', '--mode': 'mode',
    '--seed-base': 'seedBase', '--seed-strategy': 'seedStrategy', '--out': 'out',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') throw new UsageError('help');
    if (a === '--artifact') {
      if (i + 1 >= argv.length) throw new UsageError('--artifact 缺值');
      for (const v of String(argv[++i]).split(',').map((s) => s.trim()).filter(Boolean)) o.artifacts.push(v);
      continue;
    }
    if (!(a in aliases)) throw new UsageError(`未知参数 ${a}`);
    if (i + 1 >= argv.length) throw new UsageError(`${a} 缺值`);
    o[aliases[a]] = argv[++i];
  }
  for (const k of ['n', 'mode']) if (o[k] === null || o[k] === undefined || o[k] === '') throw new UsageError(`必须提供 --${k}`);
  if (!['B05', 'B02'].includes(o.task)) throw new UsageError('--task 仅允许 B05|B02');
  if (!['single', 'team'].includes(o.mode)) throw new UsageError('--mode 仅允许 single|team');
  const n = Number(o.n);
  // D3 硬下限：必须实核 --n < 3 → exit 3，不放宽、不自动补样本。
  // 227 §6：B02 收紧为 --n>=50（用户阶段⑤硬下限），B05 仍为 >=3。
  if (!Number.isInteger(n)) throw new UsageError('--n 必须是整数');
  const minN = o.task === 'B02' ? 50 : 3;
  if (n < minN) throw new UsageError(`--n 必须 >= ${minN}（${o.task} 硬下限），实际 ${n}`);
  o.n = n;
  if (!Number.isInteger(Number(o.seedBase))) throw new UsageError('--seed-base 必须是整数');
  o.seedBase = Number(o.seedBase);
  if (!['seededPRNG-uint32-v1', 'seed-base-plus-index'].includes(o.seedStrategy)) {
    throw new UsageError('--seed-strategy 仅允许 seededPRNG-uint32-v1|seed-base-plus-index');
  }
  return o;
}

function resolveFixtureRoot(spec, task) {
  if (/^v\d+$/.test(spec)) return path.join(BENCH_ROOT, 'fixtures', task, spec);
  return path.resolve(spec);
}

// Windows 坑：spawnSync 默认 stdio 在本机必返 EBUSY → 显式声明。
function spawnNode(script, args, env) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], {
    cwd: HERE, encoding: 'utf8', timeout: 600000, maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'], env,
  });
  if (r.error) return { code: null, out: '', err: String(r.error.message) };
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function meanOf(xs) {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function varianceOf(xs) {
  if (!xs.length) return 0;
  const m = meanOf(xs);
  return xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length;
}
const round4 = (x) => Math.round(x * 10000) / 10000;

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') usage();
    usage(e.message);
  }

  const outPath = opts.out ? path.resolve(opts.out) : null;
  const outRoot = outPath ? path.dirname(outPath) : path.join(BENCH_ROOT, 'runs');
  const say = (s) => console.error(`[${isoNow()}] ${s}`);

  function emit(report) {
    console.log(JSON.stringify(report, null, 2));
    if (outPath) {
      try { writeJson(outPath, report); }
      catch (e) { console.error(`无法写重复性报告 ${outPath}: ${e.message}`); }
    }
    if (report.verdict === 'BLOCKED') process.exit(EXIT.BLOCKED);
    if (report.verdict === 'UNSTABLE') process.exit(EXIT.FAIL); // 非 PASS 信号，但 verdict 字段绝不写 FAIL
    process.exit(EXIT.PASS);
  }
  function blocked(reason, extra = {}) {
    emit({
      schemaVersion: 'bench.repeat/1', taskId: opts.task, mode: opts.mode, n: opts.n,
      passRate: 0, durationMs: { mean: 0, variance: 0 },
      verdicts: [], failedSamples: [], modeStability: 'unstable', unstable: true,
      verdict: 'BLOCKED', note: '样本不足或缺材料，重复性证据不充分；不代 QA 签发',
      reason, generatedAt: isoNow(), ...extra,
    });
  }

  // 材料自检：缺 artifact / 路径不可读 → BLOCKED，不判 UNSTABLE 冒充证据充分。
  if (opts.artifacts.length === 0) blocked('缺 artifact 材料（bench-run 必填），无法取样');
  for (const a of opts.artifacts) {
    let st;
    try { st = fs.statSync(path.resolve(a)); } catch (e) { blocked(`artifact 不可读: ${a} (${e.message})`); }
    if (!st.isDirectory()) blocked(`artifact 不是目录: ${a}`);
  }
  let fixtureSpec = opts.fixture;
  if (fixtureSpec) {
    const root = resolveFixtureRoot(fixtureSpec, opts.task);
    if (!fs.existsSync(path.join(root, 'manifest.json'))) blocked(`夹具 manifest 缺失: ${root}`);
  } else {
    // 默认使用包内 v1 夹具，保证 CLI 省略 --fixture 时仍可取样。
    fixtureSpec = 'v1';
    if (!fs.existsSync(path.join(BENCH_ROOT, 'fixtures', opts.task, 'v1', 'manifest.json'))) blocked('默认夹具 v1 缺失');
  }

  const samples = [];
  const seedRng = opts.seedStrategy === 'seededPRNG-uint32-v1' ? seededPRNG(opts.seedBase) : null;
  const seedPool = [];
  const seedSet = new Set();
  const poolTarget = Math.max(SEED_POOL_SIZE, opts.n);
  if (opts.seedStrategy === 'seed-base-plus-index') {
    for (let i = 0; i < poolTarget; i++) {
      const candidate = opts.seedBase + i;
      if (!Number.isSafeInteger(candidate)) blocked(`seed-base-plus-index 超出安全整数范围: ${candidate}`);
      seedPool.push(candidate);
    }
  } else {
    while (seedPool.length < poolTarget) {
      const candidate = Math.floor(seedRng() * 0x100000000);
      if (!seedSet.has(candidate)) { seedSet.add(candidate); seedPool.push(candidate); }
    }
  }
  const seedPoolDigest = sha256Bytes(Buffer.from(JSON.stringify(seedPool), 'utf8'));
  const durations = [];
  let spawnBroken = false;
  for (let i = 0; i < opts.n; i++) {
    const seed = seedPool[i];                // ADR §3.6：从确定性生成的种子池取样
    const runId = makeRunId(seed, DETERMINISTIC_TS + seed);
    const artifact = opts.artifacts[i % opts.artifacts.length];
    // runId 含 ISO 冒号，Windows 文件系统不接受；仅对输出目录名做无损替换，报告里仍保留真实 runId。
    const outDirName = runId.replace(/:/g, '-');
    const sampleOut = path.join(outRoot, 'runs', outDirName);
    const started = Date.now();
    const childEnv = { ...process.env, BENCH_RUN_ID: runId };
    // 继承调用方 env（含 selftest-only 钩子）；正式评测不设置这些钩子时行为不变。
    const r = spawnNode('bench-run.mjs', [
      '--task', opts.task,
      '--fixture', fixtureSpec,
      '--artifact', path.resolve(artifact),
      '--mode', opts.mode,
      '--seed', String(seed),
      '--out', sampleOut,
    ], childEnv);
    durations.push(Date.now() - started);
    let child = null;
    try { child = JSON.parse(r.out); } catch { /* 子进程未产 JSON → 记为 BLOCKED 样本 */ }
    const verdict = child && ['PASS', 'FAIL', 'BLOCKED'].includes(child.verdict) ? child.verdict : 'BLOCKED';
    if (r.code === null || r.code === 3 || !child) spawnBroken = true;
    samples.push({ index: i, seed, runId, artifact: path.resolve(artifact), verdict, exit: r.code,
      sampleOut, runsReportRef: `runs/${outDirName}` });
    say(`sample ${i + 1}/${opts.n}: seed=${seed} runId=${runId} artifact=${path.basename(artifact)} verdict=${verdict} exit=${r.code}`);
  }

  const verdicts = samples.map((s) => s.verdict);
  const passed = verdicts.filter((v) => v === 'PASS').length;
  const failedSamples = samples.filter((s) => s.verdict === 'FAIL').map((s) => s.runId);
  const distinct = new Set(verdicts);
  const modeStability = distinct.size === 1 ? 'stable' : 'unstable';
  const unstable = modeStability === 'unstable';

  // 任一 BLOCKED 样本 / 子进程异常 → 汇总 BLOCKED（证据不足，不得判 UNSTABLE 冒充充分）。
  const hasBlocked = verdicts.includes('BLOCKED') || spawnBroken;
  const verdict = hasBlocked ? 'BLOCKED' : unstable ? 'UNSTABLE' : 'PASS';

  const seeds = samples.map((s) => s.seed);
  // 227 §6：B02 禁虚报——seedPoolSize === seeds.length === n === samples.length（实跑，不得「报50跑3」）。
  // B05 沿用既有口径 Math.max(SEED_POOL_SIZE, n)，逐字段不变。
  const seedPoolSize = opts.task === 'B02' ? seeds.length : Math.max(SEED_POOL_SIZE, opts.n);
  const passRate = round4(passed / opts.n);
  const verdictVariance = round4(varianceOf(verdicts.map((v) => (v === 'PASS' ? 1 : 0))));
  const report = {
    schemaVersion: 'bench.repeat/1', taskId: opts.task, mode: opts.mode, n: opts.n,
    passRate,
    durationMs: { mean: round4(meanOf(durations)), variance: round4(varianceOf(durations)) },
    verdicts, failedSamples, modeStability, unstable, verdict,
    // 合并：远端 seedPool 采样溯源字段（B05 修正）+ 本地 B02 实跑字段，两者并集。
    // B02 硬口径 seedPoolSize===seeds.length===n===samples.length；远端 seedPool.length 在
    // B02(n>=50) 下 = max(50,n)=n，与本地 seeds.length 一致，故 seedPoolSize 用本地变量，
    // 另外保留远端 seedPoolStrategy/seedPoolDigest/sampledSeedCount 作溯源。
    seeds, seedPoolSize,
    seedPoolStrategy: opts.seedStrategy,
    seedPoolDigest,
    sampledSeedCount: samples.length,
    samples,
    ...(opts.task === 'B02' ? {
      // 227 §4.2：L2-replay 无真实 token 成本 → available=false 且数值必须 null（禁兜底 0）。
      variance: verdictVariance,
      tokenCost: { source: 'none', available: false, meanTokens: null, varianceTokens: null, meanCalls: null,
        evidenceRefs: [], note: 'L2-replay 无 L1-live 调用，token 成本不可得（null，禁兜底 0）' },
    } : {}),
    note: '本 verdict 表仅表重复性证据充分性；被测产物失败在 verdicts[]/failedSamples 体现，不产生判定器 FAIL；'
      + '与 J-DET（判定器确定性）严格分列；不代 QA 签发',
    generatedAt: isoNow(),
  };
  say(`汇总 verdict=${verdict} modeStability=${modeStability} passRate=${report.passRate}`);
  emit(report);
}

await main();
