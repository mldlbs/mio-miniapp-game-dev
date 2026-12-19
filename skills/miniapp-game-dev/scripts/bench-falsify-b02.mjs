#!/usr/bin/env node
// B02 证伪器薄适配：复用 bench-falsify-b05 纯核心，身份改 B02 + 追加三分类样本期望（§5）。
// 变异只作用于 mkdtempSync 产物副本、不碰夹具/artifact 原件；patch 正文不外泄（只留 patchRef）。
// 正例（三分类校准）不进 mutant-results.json 计数，仅从 manifest 期望键对外声明。
// Exit: 0 caught>0 && survived===0 | 2 变异集空/存活/材料不可读 | 3 usage（1 不用于本脚本）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXIT, readManifest, writeJson } from './lib/bench.mjs';
import { computeFalsify, parseArgs as b05ParseArgs } from './bench-falsify-b05.mjs';

const HIDDEN_SCHEMA = 'bench.hidden/1';
class UsageError extends Error {}

export function parseArgs(argv) {
  // 复用 B05 参数解析（--artifact/--hidden-manifest/--out/--mutants-only），仅追加可选 --task。
  let task = null; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--task') { task = argv[++i]; if (!task) throw new UsageError('--task 缺值'); }
    else rest.push(argv[i]);
  }
  const o = b05ParseArgs(rest);
  if (task !== null && task !== 'B02') throw new UsageError('--task 仅允许 B02');
  o.task = task || 'B02';
  return o;
}

/**
 * B02 证伪主计算：复用 B05 核心逐条注入隐藏 mutant 跑隐藏用例；改 taskId=B02，
 * 追加三分类样本期望（仅 id/class/期望 verdict，不输出样本正文/patchRef 指向的正文）。
 */
export function computeFalsifyB02(ctx) {
  const { report, exit } = computeFalsify(ctx);   // 核心：副本注入 + 逐条 spawn 隐藏用例 + caught/survived
  report.taskId = 'B02';
  const ns = Array.isArray(ctx.hiddenManifest && ctx.hiddenManifest.negativeSamples)
    ? ctx.hiddenManifest.negativeSamples : [];
  report.negativeSampleExpectations = ns.map((s) => ({
    id: s.id, class: s.class, expectedJudge: s.expect && s.expect.judgeVerdict,
    expectedHidden: s.expect && s.expect.hiddenVerdict, caseCount: (s.expect && s.expect.caseIds || []).length,
  }));
  report.note = '变异只作用产物副本；三分类样本期望另列（不进 mutant 计数/exit），patch 正文不外泄，不代 QA 签发';
  return { report, exit };
}

const isMain = typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]).replace(/\\/g, '/').toLowerCase() === fileURLToPath(import.meta.url).replace(/\\/g, '/').toLowerCase();
if (isMain) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    if (e instanceof UsageError && e.message === 'help') {
      console.error('usage: node bench-falsify-b02.mjs --artifact <产物副本> --hidden-manifest <QA manifest> --out <mutant-results.json> [--mutants-only M-01,M-02] [--task B02]');
      process.exit(EXIT.PASS);
    }
    console.error(`usage error: ${e.message}`); process.exit(EXIT.USAGE);
  }
  let hiddenManifest;
  try { hiddenManifest = readManifest(path.resolve(opts.hiddenManifest), HIDDEN_SCHEMA); }
  catch (e) { console.error(`隐藏 manifest 不可读或校验失败 → BLOCKED: ${e.message}`); process.exit(EXIT.BLOCKED); }
  if (!fs.existsSync(opts.artifact)) { console.error(`产物副本不存在 → BLOCKED: ${opts.artifact}`); process.exit(EXIT.BLOCKED); }
  const { report, exit } = computeFalsifyB02({
    artifact: opts.artifact, hiddenManifestPath: opts.hiddenManifest, hiddenManifest,
    out: opts.out, mutantsOnly: opts.mutantsOnly,
  });
  console.log(JSON.stringify(report, null, 2));
  if (opts.out) { try { writeJson(opts.out, report); } catch (e) { console.error(`无法写 mutant-results: ${e.message}`); process.exit(EXIT.BLOCKED); } }
  process.exit(exit);
}
