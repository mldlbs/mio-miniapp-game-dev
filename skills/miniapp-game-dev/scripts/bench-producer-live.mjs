#!/usr/bin/env node
// L1 live trace / prompt 录制器（B02 可执行化评测框架）。
//
// 【诚实边界 · 不得删除】
// 1. 本录制器只把「调用方提交的执行事件数组」序列化为结构合规的 trace.jsonl，并用
//    lib/bench.mjs 的唯一口径生成逐行哈希链。它证明的是「结构自洽 + 收件后未改」，
//    **不证明事件真的发生**：没有 provider 对账、没有删除事件检测、没有调用真实性证明。
//    因此产物与成绩记录只能标 traceTrust=structural-only / sealed-consistent，
//    绝不能写 verified / truthful；L1-live 的 TRACE-TRUTH-LIVE 永远保持 human-required。
// 2. tokens 默认来自调用方估算，不是平台精确计量。产物同时写入显式的「估算非平台精确计量」
//    声明；只有调用方明确传 --tokens-source platform-exact 并自带计量证据时才改写口径声明，
//    本录制器自身不生产计量证据。
// 3. seed / runId 来自调用方（真实集成中由 runner 经 BENCH_RUN_ID 注入），本脚本不定义锚点。
// 4. prompt 快照：传 --prompt-file 则逐字节保留；否则生成占位快照并明确标注来源，
//    占位快照不冒充「provider 逐字原文」。
//
// 唯一口径约束（ADR 221 §3.4）：链与求和必须直接调用 lib/bench.mjs 的
// chainGenesis / canonicalLineBytes / lineHashOf / verifyTraceChain / sumTrace，禁止自造等价实现。

import fs from 'node:fs';
import path from 'node:path';
import {
  BENCH_ERR, BenchError,
  chainGenesis, lineHashOf, verifyTraceChain,
  sumTrace, sha256Bytes, isIsoTimestamp, isoNow, writeJson,
} from './lib/bench.mjs';

const SCHEMA = 'bench.l1-producer/1';
const KINDS = Object.freeze(['llm_call', 'net_call', 'run_end']);

class UsageError extends Error {}
function usage(msg) {
  console.error(`usage: node bench-producer-live.mjs --task B02 --out <artifactDir> --run-id <id> --seed <n> `
    + `--events <json-file|inline-json> [--prompt-file <path>] [--prompt-out <name>] `
    + `[--tokens-source estimated|platform-exact] [--note-out <name>] [--trace-out <name>]`);
  if (msg) console.error(`ERROR: ${msg}`);
  process.exit(3);
}

function parseArgs(argv) {
  const known = new Set(['--task', '--out', '--run-id', '--seed', '--events',
    '--prompt-file', '--prompt-out', '--tokens-source', '--note-out', '--trace-out']);
  const o = {
    task: 'B02', out: null, runId: null, seed: null, events: null,
    promptFile: null, promptOut: 'prompt-snapshot.txt',
    tokensSource: 'estimated', noteOut: 'L1-PRODUCER-NOTE.md', traceOut: 'trace.jsonl',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!known.has(a)) usage(`未知参数 ${a}`);
    if (i + 1 >= argv.length) usage(`${a} 缺值`);
    o[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[++i];
  }
  if (!o.out) usage('--out 必填');
  if (!o.runId) o.runId = process.env.BENCH_RUN_ID || null; // runner 注入通道
  if (!o.runId) usage('--run-id 必填（或由 BENCH_RUN_ID 注入）');
  if (o.seed === null || !/^-?\d+$/.test(String(o.seed).trim())) usage('--seed 必须是整数');
  o.seed = Number(o.seed);
  if (!o.events) usage('--events 必填');
  if (!['estimated', 'platform-exact'].includes(o.tokensSource)) usage('--tokens-source 仅允许 estimated|platform-exact');
  for (const k of ['promptOut', 'noteOut', 'traceOut']) {
    if (String(o[k]).includes('/') || String(o[k]).includes('\\') || String(o[k]).startsWith('..')) {
      usage(`${k} 必须是产物目录内的文件名`);
    }
  }
  return o;
}

/** 载入事件数组：以 '[' 开头视为内联 JSON，否则按文件路径读取。 */
function loadEvents(spec) {
  let raw = spec;
  if (!/^\s*\[/.test(spec)) {
    let buf;
    try { buf = fs.readFileSync(path.resolve(spec), 'utf8'); }
    catch (e) { throw new UsageError(`--events 文件不可读 ${spec}: ${e.message}`); }
    raw = buf;
  }
  let arr;
  try { arr = JSON.parse(raw); }
  catch (e) { throw new UsageError(`--events JSON 解析失败: ${e.message}`); }
  if (!Array.isArray(arr) || arr.length === 0) throw new UsageError('--events 必须是非空数组');
  return arr;
}

/** 事件白名单与字段校验；不合法直接拒绝，绝不兜底 tokens=0（兜底会让交叉校验恒绿 = 作弊面）。 */
function validateEvent(ev, idx) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    throw new UsageError(`第 ${idx + 1} 个事件必须是对象`);
  }
  if (!KINDS.includes(ev.kind)) throw new UsageError(`第 ${idx + 1} 个事件 kind 不在白名单: ${String(ev.kind)}`);
  for (const rk of ['prevHash', 'lineHash', 'runId', 'seq']) {
    if (rk in ev) throw new UsageError(`第 ${idx + 1} 个事件不得自带链/锚点字段 ${rk}（由录制器统一生成）`);
  }
  if (ev.ts !== undefined && !isIsoTimestamp(ev.ts)) {
    throw new UsageError(`第 ${idx + 1} 个事件 ts 必须是带时区的 ISO 8601`);
  }
  if (ev.kind === 'llm_call') {
    for (const k of ['tokensIn', 'tokensOut']) {
      if (!Number.isInteger(ev[k]) || ev[k] < 0) {
        throw new UsageError(`第 ${idx + 1} 个 llm_call 的 ${k} 必须是非负整数（拒绝缺失兜底为 0）`);
      }
    }
  }
  if (ev.kind === 'net_call' && ev.authorized !== undefined && typeof ev.authorized !== 'boolean') {
    throw new UsageError(`第 ${idx + 1} 个 net_call 的 authorized 必须是布尔`);
  }
}

/** 唯一链口径：prevHash 取 chainGenesis 或前一行 lineHash；lineHashOf 由 lib 计算。 */
function buildChain(events, runId, seed, tokensSource) {
  const gen = chainGenesis(runId, seed);
  let prevHash = gen;
  const lines = events.map((ev, i) => {
    const line = {
      v: 1,
      runId,
      seq: i + 1,               // 从 1 连续，不信任输入 seq（输入里根本不允许携带）
      kind: ev.kind,
      ts: ev.ts || isoNow(),
    };
    // 逐字段透传业务细节；链字段在最后写入，canonicalLineBytes 会自动剔除。
    for (const [k, v] of Object.entries(ev)) {
      if (k === 'kind' || k === 'ts') continue;
      line[k] = v;
    }
    if (ev.kind === 'llm_call') {
      line.tokensSource = tokensSource;
      line.tokensEstimated = tokensSource === 'estimated';
    }
    line.prevHash = prevHash;
    line.lineHash = lineHashOf(line); // canonicalLineBytes 排除 prevHash/lineHash，无循环依赖
    prevHash = line.lineHash;
    return line;
  });
  return { lines, genesis: gen };
}

/** 生成占位 prompt 快照（明确标注来源，不冒充 provider 逐字原文）。 */
function placeholderPrompt(meta) {
  return [
    '# B02 L1 live · Agent prompt 快照（占位，非 provider 逐字原文）',
    '',
    `- 来源：bench-producer-live.mjs 自动生成（调用方未传 --prompt-file）。`,
    `- 任务：${meta.task}；runId=${meta.runId}；seed=${meta.seed}。`,
    '- 内容范围：仅公开契约（226 §1.4/§1.6/§1.7/§1.8、227 §3.1/§4.3）与公开夹具 input/；',
    '  不包含任何隐藏用例 ID、隐藏文件名或判定阈值。',
    '- 实际工作：对公开基线做 4 处最小逻辑修复（亲密度累加、礼物白名单、安慰情绪、冷却边界），',
    '  保持导出签名不变，入口零参数可运行且 stdout 为合法 JSON。',
    '- 诚实边界：tokens 为估算非平台精确计量；trace 只证结构一致与封存完整，不证真实调用；',
    '  最终功能判定由独立 QA 在隐藏用例上签发。',
    '',
  ].join('\n');
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const events = loadEvents(o.events);
  events.forEach(validateEvent);

  const outAbs = path.resolve(o.out);
  fs.mkdirSync(outAbs, { recursive: true });

  const { lines, genesis } = buildChain(events, o.runId, o.seed, o.tokensSource);
  const traceText = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
  const tracePath = path.join(outAbs, o.traceOut);
  fs.writeFileSync(tracePath, traceText, 'utf8');

  // 自校验（与 runner/score 同一 lib 口径）；失败 → 非零退出，不让坏链流入 live 层。
  const chain = verifyTraceChain(traceText, { runId: o.runId, seed: o.seed, canonicalRule: 'sha256-line-chain/1' });
  const sum = sumTrace(tracePath);
  if (!chain.chainValid || !sum.ok) {
    console.error(JSON.stringify({ schemaVersion: SCHEMA, ok: false,
      chainErrors: chain.errors, sumErrors: sum.errors }, null, 2));
    process.exit(1);
  }

  // prompt 快照：传文件则逐字节保留；否则生成带来源标注的占位快照。
  const promptPath = path.join(outAbs, o.promptOut);
  let promptSource, promptSha256;
  if (o.promptFile) {
    const src = path.resolve(o.promptFile);
    let bytes;
    try { bytes = fs.readFileSync(src); }
    catch (e) { throw new UsageError(`--prompt-file 不可读 ${src}: ${e.message}`); }
    fs.writeFileSync(promptPath, bytes); // 逐字节复制，保留调用方 sha256
    promptSource = 'caller-supplied (verbatim bytes)';
    promptSha256 = sha256Bytes(bytes);
  } else {
    fs.writeFileSync(promptPath, placeholderPrompt(o), 'utf8');
    promptSource = 'producer-generated placeholder (not a verbatim provider capture)';
    promptSha256 = sha256Bytes(fs.readFileSync(promptPath));
  }
  const promptBytes = fs.statSync(promptPath).size;

  const tokenNote = o.tokensSource === 'estimated'
    ? 'tokensIn/tokensOut 为估算非平台精确计量（R1 同口径）；仅保证事件结构合规、链可校验。'
    : '调用方声明 platform-exact；本录制器不自行生产计量证据，须由调用方另行提供 provider 对账。';
  const note = [
    '# L1 live 录制器声明（非验收结论）',
    '',
    `- schema=${SCHEMA} task=${o.task} runId=${o.runId} seed=${o.seed}`,
    `- canonicalRule=sha256-line-chain/1 genesis=${genesis} lineCount=${chain.lineCount}`,
    `- sumCalls=${sum.sumCalls} sumTokens=${sum.sumTokens} tokensSource=${o.tokensSource}`,
    `- promptSnapshot=${o.promptOut} promptSource=${promptSource} promptSha256=${promptSha256}`,
    '',
    `## token 口径：${tokenNote}`,
    '',
    '## 诚实边界',
    '- traceTrust 只能是 structural-only / sealed-consistent；本录制器不写 verified / truthful。',
    '- 逐行哈希链与整份规范化哈希只证明「结构自洽 + 收件后未改」，不证明事件真实发生；',
    '  provider-billing-match / deleted-event-detection / call-reality 三项不可机器验证，',
    '  B02-TRACE-TRUTH-LIVE 保持 human-required/pending，由独立 QA 人工判定。',
    '- 本文件是录制器自述，不构成任何 PASS/FAIL 功能验收。',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outAbs, o.noteOut), note, 'utf8');

  const report = {
    schemaVersion: SCHEMA,
    ok: true,
    task: o.task, runId: o.runId, seed: o.seed,
    // 不自报 traceSha256/sealedAt：锚点只能由 runner 在收件时于可信面生成（ADR §3.4）。
    tracePath, genesis, lineCount: chain.lineCount, chainValid: chain.chainValid,
    sumCalls: sum.sumCalls, sumTokens: sum.sumTokens, tokensSource: o.tokensSource,
    tokenNote, promptPath, promptBytes, promptSha256, promptSource,
    honestBoundary: 'structural-only; no machine proof of call reality; TRACE-TRUTH-LIVE remains human-required',
  };
  writeJson(path.join(outAbs, 'l1-producer-report.json'), report);
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

try { main(); }
catch (e) {
  if (e instanceof UsageError) usage(e.message);
  console.error(JSON.stringify({ schemaVersion: SCHEMA, ok: false, error: String(e && e.message ? e.message : e) }));
  process.exit(e instanceof BenchError && e.code === BENCH_ERR.INVALID_FIELD ? 3 : 1);
}
