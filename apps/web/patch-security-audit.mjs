#!/usr/bin/env node
// Usage (from apps/web):  node patch-security-audit.mjs scripts/security-audit.mjs
// Makes a .bak copy, applies each fix, and aborts without writing if any snippet is not found.
import fs from 'node:fs';

const target = process.argv[2] || 'scripts/security-audit.mjs';
let src = fs.readFileSync(target, 'utf8');

const TRUSTING_OLD = String.raw`/\bp_(user|actor|author|owner|uid)\b|\buser_id\b|\b\w*_uid\b/i`;
const TRUSTING_NEW = String.raw`/\bp_(user|actor|author|owner|uid|target|member|profile|account)\w*\b|\b\w*user_id\b|\b\w*_uid\b/i`;

const edits = [
  {
    name: '1. reset session state after every behavior block',
    from: String.raw`catch (e) { err = e; try { await db.query('rollback'); } catch { /* */ } }
      const exp = expect[b[1]];`,
    to: String.raw`catch (e) { err = e; }
      try { await db.query('rollback'); await db.query('reset all'); } catch { /* */ }
      const exp = expect[b[1]];`,
  },
  {
    name: '2. validate --fail-on',
    from: `const SEV = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };`,
    to: `const SEV = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
if (!['critical', 'high', 'medium', 'low'].includes(OPT.failOn)) {
  console.error(\`Invalid --fail-on="\${OPT.failOn}". Use critical|high|medium|low.\`);
  process.exit(2);
}`,
  },
  {
    name: '3. quote args on Windows (shell: true)',
    from: `function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {`,
    to: `function run(cmd, args, opts = {}) {
  const win = process.platform === 'win32';
  const a = win ? args.map((x) => (/[\\s&|<>^"]/.test(x) ? \`"\${x.replace(/"/g, '\\\\"')}"\` : x)) : args;
  return spawnSync(cmd, a, {`,
  },
  {
    name: '4. honest ENV-tracked message',
    from: `'.env file is committed to git', 'Remove from history and rotate every key inside.'`,
    to: `'.env file is tracked or not ignored by git', 'If it was ever committed: remove from history and rotate every key inside. If only untracked: add it to .gitignore.'`,
  },
  {
    name: '5. drop static duplicates when live DB check runs',
    from: `  drop('SQL-rls-static');\n`,
    to: `  for (const id of ['SQL-rls-static', 'SQL-definer-search_path', 'SQL-definer-anon-exec-user-arg', 'SQL-definer-anon-exec', 'SQL-definer-auth-exec-user-arg']) drop(id);\n`,
  },
  {
    name: '6. DB-auth-truncate: high -> medium (PostgREST does not expose TRUNCATE)',
    from: `add('DB-auth-truncate', 'high',`,
    to: `add('DB-auth-truncate', 'medium',`,
  },
  {
    name: '7. PLACEHOLDER no longer hides anything containing "test"',
    from: `|dummy|test|fake|`,
    to: `|dummy|fake|`,
  },
  {
    name: '8. wider user-id argument heuristic (static + live)',
    from: TRUSTING_OLD,
    to: TRUSTING_NEW,
    all: true,
  },
];

let failed = false;
for (const e of edits) {
  const n = src.split(e.from).length - 1;
  if (n === 0 || (!e.all && n > 1)) { console.error(`FAIL  ${e.name}  (matches: ${n})`); failed = true; continue; }
  src = src.split(e.from).join(e.to);
  console.log(`ok    ${e.name}${e.all ? ` (x${n})` : ''}`);
}
if (failed) { console.error('\nNothing written.'); process.exit(1); }
fs.copyFileSync(target, target + '.bak');
fs.writeFileSync(target, src);
console.log(`\nPatched ${target} (backup: ${target}.bak)`);
