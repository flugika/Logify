#!/usr/bin/env node
// Usage (from apps/web):  node patch-security-audit-2.mjs scripts/security-audit.mjs
import fs from 'node:fs';

const target = process.argv[2] || 'scripts/security-audit.mjs';
let src = fs.readFileSync(target, 'utf8');

const edits = [
  {
    name: '1. innerHTML = \'\' followed by a // comment is still "clearing a node"',
    from: `const v = m[2].trim();`,
    to: `const v = m[2].replace(/\\/\\/.*$/, '').trim();`,
  },
  {
    name: '2. vitest.setup.* counts as test code (no secret-looking false positives)',
    from: String.raw`/(\.test\.|\.spec\.|`,
    to: String.raw`/(\.test\.|\.spec\.|vitest\.setup\.|`,
  },
];

let failed = false;
for (const e of edits) {
  const n = src.split(e.from).length - 1;
  if (n !== 1) { console.error(`FAIL  ${e.name}  (matches: ${n})`); failed = true; continue; }
  src = src.replace(e.from, () => e.to);
  console.log(`ok    ${e.name}`);
}
if (failed) { console.error('\nNothing written.'); process.exit(1); }
fs.copyFileSync(target, target + '.bak2');
fs.writeFileSync(target, src);
console.log(`\nPatched ${target} (backup: ${target}.bak2)`);
