#!/usr/bin/env node
// Pack-level self-check (because settings.json has vanished 4 times and the official
// register_expert.py still exits 0 when validation fails).
// Run: node scripts/verify-pack.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const checks = [];
function check(id, fn) {
  try {
    const detail = fn();
    checks.push({ id, status: 'PASS', detail: detail || '' });
  } catch (e) {
    checks.push({ id, status: 'FAIL', detail: String(e && e.message ? e.message : e) });
  }
}
function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

check('settings.json', () => {
  const p = path.join(ROOT, 'settings.json');
  must(fs.existsSync(p), 'settings.json missing (Team expert needs {"agent":"miniapp-game-dev"})');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  must(j.agent === 'miniapp-game-dev', `agent=${j.agent}`);
  return `agent=${j.agent}`;
});

check('plugin.json', () => {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, '.codebuddy-plugin', 'plugin.json'), 'utf8'));
  must(j.version, 'missing version');
  for (const a of j.agents || []) {
    must(fs.existsSync(path.join(ROOT, a)), `agent file missing: ${a}`);
  }
  return `version=${j.version}, agents=${(j.agents || []).length}`;
});

check('skill scripts', () => {
  const dir = path.join(ROOT, 'skills', 'miniapp-game-dev', 'scripts');
  const need = ['g6-fidelity.mjs', 'probe-skeleton.js', 'skeleton-hash.mjs', 'workline-lock.mjs', 'studio-gate.mjs', 'selftest.mjs'];
  for (const f of need) must(fs.existsSync(path.join(dir, f)), `missing script: ${f}`);
  return `${need.length} scripts present`;
});

check('ui-kit assets', () => {
  const dir = path.join(ROOT, 'skills', 'miniapp-game-dev', 'assets', 'ui-kit');
  const need = ['ui-kit.css', 'ui-kit.js', 'demo.html'];
  for (const f of need) must(fs.existsSync(path.join(dir, f)), `missing asset: ${f}`);
  return `${need.length} files present`;
});

check('selftest all passed', () => {
  const dir = path.join(ROOT, 'skills', 'miniapp-game-dev', 'scripts');
  const r = spawnSync(process.execPath, [path.join(dir, 'selftest.mjs')], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  must(r.status === 0, `selftest exit=${r.status}: ${out.slice(-300)}`);
  const m = /(\d+)\/(\d+) passed/.exec(out);
  must(m, 'no summary line');
  must(m[1] === m[2], `not all passed: ${m[0]}`);
  return m[0];
});

let failed = 0;
console.log(`verify-pack: ${ROOT}`);
for (const c of checks) {
  if (c.status === 'FAIL') failed++;
  console.log(`[${c.status}] ${c.id}${c.detail ? ': ' + c.detail : ''}`);
}
console.log(failed ? `FAIL (${failed} checks failed)` : 'PASS');
process.exit(failed ? 1 : 0);
