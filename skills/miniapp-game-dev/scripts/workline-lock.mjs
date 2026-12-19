#!/usr/bin/env node
// Workline governance: single writer per source file + build lock + artifact md5 seal.
// Lockfile default: ./.studio-lock.json (override with --lock <path>).
//
// Commands:
//   node workline-lock.mjs register --line <name> --file <path>[,<path>] [--file ...]
//   node workline-lock.mjs unregister --line <name>
//   node workline-lock.mjs check --line <name> --file <path>
//   node workline-lock.mjs acquire-build --line <name> [--stale-ms 600000]
//   node workline-lock.mjs release-build --line <name>
//   node workline-lock.mjs seal --line <name> --artifact <path>
//   node workline-lock.mjs verify --artifact <path>
//   node workline-lock.mjs status
// Exit: 0 ok | 1 conflict / refused / drift | 2 not found / usage error
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function getOpt(args, name, dflt) {
  let out = dflt;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && i + 1 < args.length) out = args[i + 1];
  }
  return out;
}
function getAll(args, name) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && i + 1 < args.length) out.push(args[i + 1]);
  }
  return out;
}

const argv = process.argv.slice(2);
const cmd = argv[0];
const rest = argv.slice(1);
const lockPath = path.resolve(getOpt(argv, '--lock', '.studio-lock.json'));

function norm(p) {
  return String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').toLowerCase();
}
function hasGlob(p) {
  return p.includes('*');
}
function globToRe(p) {
  const s = p
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp('^' + s + '$');
}
function overlaps(a, b) {
  if (a === b) return true;
  const ag = hasGlob(a);
  const bg = hasGlob(b);
  if (ag && bg) {
    const pa = a.split('*')[0];
    const pb = b.split('*')[0];
    return pa.startsWith(pb) || pb.startsWith(pa);
  }
  if (ag) return globToRe(a).test(b);
  if (bg) return globToRe(b).test(a);
  return false;
}

function load() {
  if (!fs.existsSync(lockPath)) return { version: 1, lines: {}, build: null, seals: {} };
  return JSON.parse(fs.readFileSync(lockPath, 'utf8'));
}
function save(data) {
  fs.writeFileSync(lockPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}
function fail(msg, code = 1) {
  console.error(`❌ ${msg}`);
  process.exit(code);
}
function ok(msg) {
  console.log(`✅ ${msg}`);
}
function md5File(p) {
  const buf = fs.readFileSync(p);
  return { md5: crypto.createHash('md5').update(buf).digest('hex'), size: buf.length };
}

if (!cmd || cmd === 'help' || cmd === '--help') {
  console.log('usage: node workline-lock.mjs <register|unregister|check|acquire-build|release-build|seal|verify|status> [options]');
  process.exit(cmd ? 0 : 2);
}

const data = load();

if (cmd === 'status') {
  console.log(JSON.stringify(data, null, 2));
  process.exit(0);
}

if (cmd === 'register') {
  const line = getOpt(rest, '--line', null);
  if (!line) fail('register requires --line <name>', 2);
  const files = [];
  for (const f of getAll(rest, '--file')) {
    for (const part of f.split(',')) {
      if (part.trim()) files.push(norm(part.trim()));
    }
  }
  if (!files.length) fail('register requires --file <path>[,<path>]', 2);
  const conflicts = [];
  for (const [other, info] of Object.entries(data.lines)) {
    if (other === line) continue;
    for (const of of info.files) {
      for (const f of files) {
        if (overlaps(of, f)) conflicts.push(`${other} owns ${of} (conflict with ${f})`);
      }
    }
  }
  if (conflicts.length) {
    fail(`单写者冲突，拒绝登记 ${line}:\n  ` + conflicts.join('\n  '), 1);
  }
  data.lines[line] = { files: Array.from(new Set(files)), registeredAt: new Date().toISOString() };
  save(data);
  ok(`registered ${line}: ${data.lines[line].files.join(', ')}`);
  process.exit(0);
}

if (cmd === 'unregister') {
  const line = getOpt(rest, '--line', null);
  if (!line) fail('unregister requires --line <name>', 2);
  if (!data.lines[line]) fail(`line not registered: ${line}`, 2);
  delete data.lines[line];
  if (data.build && data.build.owner === line) data.build = null;
  save(data);
  ok(`unregistered ${line}`);
  process.exit(0);
}

if (cmd === 'check') {
  const line = getOpt(rest, '--line', null);
  const file = getOpt(rest, '--file', null);
  if (!line || !file) fail('check requires --line <name> --file <path>', 2);
  const f = norm(file);
  for (const [other, info] of Object.entries(data.lines)) {
    if (other === line) continue;
    for (const of of info.files) {
      if (overlaps(of, f)) fail(`${other} owns ${of}; ${line} must not edit ${file}`, 1);
    }
  }
  if (!data.lines[line]) {
    ok(`no conflict for ${file} (warning: ${line} not registered)`);
  } else {
    ok(`no conflict for ${file} (line=${line})`);
  }
  process.exit(0);
}

if (cmd === 'acquire-build') {
  const line = getOpt(rest, '--line', null);
  if (!line) fail('acquire-build requires --line <name>', 2);
  const staleMs = Number(getOpt(rest, '--stale-ms', '600000'));
  const now = Date.now();
  const b = data.build;
  if (b && b.owner !== line) {
    const age = now - (b.startedAtMs || 0);
    // CLI 进程是短命的，不能拿 CLI 自身 pid 判断存活；以时间戳超时为准（默认 10 分钟）。
    const stale = age > staleMs;
    if (!stale) {
      fail(`build lock held by ${b.owner} (age=${Math.round(age / 1000)}s, stale after ${Math.round(staleMs / 1000)}s); wait or release`, 1);
    }
    console.error(`⚠️ taking over stale build lock from ${b.owner} (age=${Math.round(age / 1000)}s)`);
  }
  data.build = {
    owner: line,
    callerPid: process.ppid,
    startedAt: new Date(now).toISOString(),
    startedAtMs: now,
  };
  save(data);
  ok(`build lock acquired by ${line} (caller pid=${process.ppid})`);
  process.exit(0);
}

if (cmd === 'release-build') {
  const line = getOpt(rest, '--line', null);
  if (!line) fail('release-build requires --line <name>', 2);
  if (!data.build) fail('no build lock held', 1);
  if (data.build.owner !== line) fail(`build lock held by ${data.build.owner}, not ${line}`, 1);
  data.build = null;
  save(data);
  ok(`build lock released by ${line}`);
  process.exit(0);
}

if (cmd === 'seal') {
  const line = getOpt(rest, '--line', null);
  const artifact = getOpt(rest, '--artifact', null);
  if (!line || !artifact) fail('seal requires --line <name> --artifact <path>', 2);
  if (!data.build) fail('no build lock held — run acquire-build before seal', 1);
  if (data.build.owner !== line) fail(`build lock held by ${data.build.owner}, not ${line}`, 1);
  if (!fs.existsSync(artifact)) fail(`artifact not found: ${artifact}`, 2);
  const abs = path.resolve(artifact);
  const { md5, size } = md5File(abs);
  const key = norm(path.relative(process.cwd(), abs) || abs);
  const prev = data.seals[key];
  const rec = { md5, size, sealedAt: new Date().toISOString(), by: line, buildOwner: data.build.owner };
  if (prev) {
    rec.history = (prev.history || []).concat([{ md5: prev.md5, size: prev.size, sealedAt: prev.sealedAt, by: prev.by }]).slice(-20);
  }
  data.seals[key] = rec;
  save(data);
  ok(`sealed ${key}: md5=${md5} size=${size}`);
  process.exit(0);
}

if (cmd === 'verify') {
  const artifact = getOpt(rest, '--artifact', null);
  if (!artifact) fail('verify requires --artifact <path>', 2);
  if (!fs.existsSync(artifact)) fail(`artifact not found: ${artifact}`, 2);
  const abs = path.resolve(artifact);
  const key = norm(path.relative(process.cwd(), abs) || abs);
  const rec = data.seals[key] || data.seals[norm(artifact)] || data.seals[norm(abs)];
  if (!rec) fail(`no seal recorded for ${key}`, 2);
  const { md5, size } = md5File(abs);
  if (md5 !== rec.md5) {
    fail(`DRIFT: ${key} md5=${md5} size=${size}, sealed md5=${rec.md5} size=${rec.size} (sealedAt=${rec.sealedAt} by=${rec.by}) — 产物被重建/改动，需重锁并声明工作线`, 1);
  }
  ok(`verified ${key}: md5=${md5} size=${size}`);
  process.exit(0);
}

fail(`unknown command: ${cmd}`, 2);
