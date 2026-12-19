#!/usr/bin/env node
// Skeleton fingerprint comparator — machine check for "换皮" (reskin).
// Usage:
//   node skeleton-hash.mjs --before before.probe.json --after after.probe.json [--json]
//   node skeleton-hash.mjs --before-html before.html --after-html after.html [--json]
// Exit: 0 SKELETON_CHANGED | 1 RESKIN / NO_CHANGE / SUSPECT_SKELETON_UNCHANGED | 2 BLOCKED/usage error
import fs from 'node:fs';
import { compareProbes, treeFromHtml } from './lib/skeleton.mjs';

function getOpt(args, name) {
  let out = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && i + 1 < args.length) out = args[i + 1];
  }
  return out;
}

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const beforeProbe = getOpt(args, '--before');
const afterProbe = getOpt(args, '--after');
const beforeHtml = getOpt(args, '--before-html');
const afterHtml = getOpt(args, '--after-html');

function emit(obj, exitCode) {
  if (asJson) console.log(JSON.stringify(obj, null, 2));
  else {
    console.log(`verdict=${obj.verdict}`);
    if (obj.detail) console.log(`detail: ${obj.detail}`);
  }
  process.exit(exitCode);
}

try {
  if (beforeProbe && afterProbe) {
    const a = JSON.parse(fs.readFileSync(beforeProbe, 'utf8'));
    const b = JSON.parse(fs.readFileSync(afterProbe, 'utf8'));
    const r = compareProbes(a, b);
    const exit = r.verdict === 'SKELETON_CHANGED' ? 0 : 1;
    emit({ mode: 'probe', ...r, before: beforeProbe, after: afterProbe }, exit);
  } else if (beforeHtml && afterHtml) {
    const a = treeFromHtml(fs.readFileSync(beforeHtml, 'utf8'));
    const b = treeFromHtml(fs.readFileSync(afterHtml, 'utf8'));
    const changed = a.hash !== b.hash;
    const verdict = changed ? 'SKELETON_CHANGED' : 'SUSPECT_SKELETON_UNCHANGED';
    const detail = changed
      ? `tag tree changed ${a.hash} (${a.tokens} tokens) -> ${b.hash} (${b.tokens} tokens)`
      : `tag tree identical (${a.hash}, ${a.tokens} tokens); static HTML cannot prove style-only change — use probe-skeleton.js in a real browser`;
    emit({ mode: 'html', verdict, detail, beforeHash: a.hash, afterHash: b.hash }, changed ? 0 : 1);
  } else {
    emit({
      verdict: 'BLOCKED',
      detail: 'need --before/--after (probe JSON) or --before-html/--after-html',
    }, 2);
  }
} catch (err) {
  emit({ verdict: 'BLOCKED', detail: String(err && err.message ? err.message : err) }, 2);
}
