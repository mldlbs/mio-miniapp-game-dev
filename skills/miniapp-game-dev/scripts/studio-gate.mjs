#!/usr/bin/env node
// 约束引擎：按 manifest 统一执行全部门禁，汇总 G0~G6 的机器可读裁决。
// 它不是新的门禁，而是把已有门禁（npm test / g6-fidelity / workline-lock / 自定义审计）
// 收进一个不可绕过的入口：缺必需门禁、超时、非零退出都会被判 FAIL/BLOCKED。
//
// Usage:
//   node studio-gate.mjs --manifest .studio-gates.json [--out reports/gates.json] [--only G2,G6] [--cwd <dir>]
// Manifest:
//   {
//     "version": 1,
//     "project": "bamboo",
//     "timeoutMs": 300000,
//     "require": ["G2", "G6"],
//     "gates": [
//       { "id": "G2", "name": "unit tests", "cmd": "npm test" },
//       { "id": "G6", "name": "fidelity", "cmd": "node scripts/g6-fidelity.mjs --claim alignment ..." }
//     ]
//   }
// Exit: 0 PASS | 1 FAIL | 2 BLOCKED | 3 usage error
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function getOpt(args, name, dflt) {
  let out = dflt;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && i + 1 < args.length) out = args[i + 1];
  }
  return out;
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('usage: node studio-gate.mjs --manifest <file> [--out <report.json>] [--only G2,G6] [--cwd <dir>]');
  process.exit(0);
}
const manifestPath = path.resolve(getOpt(args, '--manifest', '.studio-gates.json'));
const outPath = getOpt(args, '--out', null);
const cwd = path.resolve(getOpt(args, '--cwd', process.cwd()));
const only = getOpt(args, '--only', null);
const onlySet = only ? new Set(only.split(',').map((s) => s.trim()).filter(Boolean)) : null;

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (e) {
  console.error(`❌ cannot read manifest ${manifestPath}: ${e.message}`);
  process.exit(3);
}
const gates = Array.isArray(manifest.gates) ? manifest.gates : null;
if (!gates || !gates.length) {
  console.error('❌ manifest.gates must be a non-empty array');
  process.exit(3);
}
const seen = new Set();
for (const g of gates) {
  if (!g || !g.id || !g.cmd) {
    console.error('❌ each gate needs { id, cmd }');
    process.exit(3);
  }
  if (seen.has(g.id)) {
    console.error(`❌ duplicate gate id: ${g.id}`);
    process.exit(3);
  }
  seen.add(g.id);
}
const required = Array.isArray(manifest.require) ? manifest.require.slice() : [];

const results = [];
for (const g of gates) {
  if (onlySet && !onlySet.has(g.id)) continue;
  const timeout = Number(g.timeoutMs || manifest.timeoutMs || 300000);
  const passCodes = Array.isArray(g.passCodes) ? g.passCodes : [0];
  const blockedCodes = Array.isArray(g.blockedCodes) ? g.blockedCodes : manifest.blockedCodes || [2];
  const started = Date.now();
  const r = spawnSync(g.cmd, { shell: true, cwd, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 });
  const durationMs = Date.now() - started;
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
  const code = r.status;
  let status;
  if (timedOut) status = 'FAIL';
  else if (passCodes.includes(code)) status = 'PASS';
  else if (blockedCodes.includes(code)) status = 'BLOCKED';
  else status = 'FAIL';
  const output = ((r.stdout || '') + (r.stderr || '')).trim();
  const rec = {
    id: g.id,
    name: g.name || '',
    cmd: g.cmd,
    status,
    exitCode: code,
    timedOut,
    durationMs,
    outputTail: output.slice(-2000),
  };
  if (r.error && !timedOut) rec.error = String(r.error.message || r.error);
  results.push(rec);
}

const missing = required.filter((id) => !results.some((x) => x.id === id));
for (const id of missing) {
  results.push({
    id,
    name: '(required gate missing)',
    cmd: '',
    status: 'BLOCKED',
    exitCode: null,
    timedOut: false,
    durationMs: 0,
    outputTail: 'required gate not present in manifest (or excluded by --only)',
  });
}

let verdict = 'PASS';
if (results.some((x) => x.status === 'FAIL')) verdict = 'FAIL';
else if (results.some((x) => x.status === 'BLOCKED')) verdict = 'BLOCKED';
else if (!results.some((x) => x.status === 'PASS')) verdict = 'BLOCKED';

const report = {
  engine: 'studio-gate.mjs',
  version: 1,
  project: manifest.project || '',
  manifest: manifestPath,
  verdict,
  note: 'runner 只汇总执行，不替代 QA 签发；任何必需门禁缺失/失败/超时都不得称通过。',
  generatedAt: new Date().toISOString(),
  required,
  missingRequired: missing,
  gates: results,
};

if (outPath) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

console.log(`studio-gate  verdict=${verdict}  gates=${results.length}  required=${required.length}`);
for (const r of results) {
  const meta = r.timedOut ? 'timeout' : `exit=${r.exitCode}`;
  console.log(`[${r.status}] ${r.id} ${r.name} (${meta}, ${r.durationMs}ms)`);
}
if (outPath) console.log(`report: ${outPath}`);
process.exit(verdict === 'PASS' ? 0 : verdict === 'FAIL' ? 1 : 2);
