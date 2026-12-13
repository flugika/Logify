#!/usr/bin/env node
/**
 * Logify - Security Audit v3 (single command)
 *
 * Place at  apps/web/scripts/security-audit.mjs
 *
 *   node scripts/security-audit.mjs                       static checks + dependency audit
 *   node scripts/security-audit.mjs --db                  + live Postgres checks (catalog + supabase/snippets/99_verify_*.sql)
 *   node scripts/security-audit.mjs --all                everything below (needs `supabase start` + a build)
 *   node scripts/security-audit.mjs --all --url=http://localhost:3000    + probe the running server (cron / webhook fail-open)
 *   node scripts/security-audit.mjs --db --allow-remote --db-url=$PROD_RO_URL   READ-ONLY run against the real database
 *   node scripts/security-audit.mjs --db --print-hashes   print function hashes / action hashes / staff ids to paste into the allow file
 *
 * Needs Node >= 18. No new dependencies (uses `pg` from apps/web devDependencies for --db). Never modifies project files.
 * Writes docs/security-report.md and docs/security-report.json.
 *
 * Exit code 1 when: a finding >= --fail-on, OR any check FAILED to run (a check that could not run is not a pass).
 *
 * Flags
 *   --db                 live DB checks. Default URL: $SUPABASE_DB_URL or postgresql://postgres:postgres@127.0.0.1:54322/postgres
 *                        Non-local hosts are refused unless --allow-remote (then the session is forced READ ONLY, no behavior blocks).
 *   --db-url=<url>       override the DB URL
 *   --allow-remote       allow --db against a non-local host (read-only). NEVER makes --db-tests run on a remote DB.
 *   --tests              run security-relevant unit tests (vitest projects node+dom)
 *   --all-tests          with --tests: run EVERY unit test instead of the file allow-list (default in --all; --security-only turns it off)
 *   --security-only      with --all: keep the file allow-list for unit tests
 *   --db-tests           run tests/db suites (vitest project db) - local DB only
 *   --bundle | --build   scan .next/static for secrets (--build runs the build first)
 *   --url=<base>         probe a running server (headers, cookies, exposed files, cron/webhook without credentials)
 *   --print-hashes       print suggested values for "_hash", "actionFilesReviewed", "expectedStaffIds" and the SEC tags seen
 *   --skip-audit         skip dependency audit (offline)
 *   --fail-on=<sev>      critical|high|medium|low   (default: high) -> exit code 1
 *   --root=<path>        monorepo root
 *   --all               --db --tests --all-tests --db-tests --bundle
 *
 * Suppressions
 *   - add the comment `security-audit-ignore` on a line to skip it
 *   - apps/web/scripts/security-audit.allow.json  (see the keys read in the ALLOW loader below)
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// ───────────────────────── args / paths ─────────────────────────
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const FULL = has('--all');
const OPT = {
  db: FULL || has('--db'),
  allowRemote: has('--allow-remote'),
  dbUrl: val('db-url') || process.env.SUPABASE_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  tests: FULL || has('--tests'),
  allTests: (FULL && !has('--security-only')) || has('--all-tests'),
  dbTests: FULL || has('--db-tests'),
  bundle: FULL || has('--bundle') || has('--build'),
  build: has('--build'),
  audit: !has('--skip-audit'),
  url: val('url'),
  printHashes: has('--print-hashes'),
  failOn: val('fail-on') || 'high',
};

const SEV = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
if (!['critical', 'high', 'medium', 'low'].includes(OPT.failOn)) {
  console.error(`Invalid --fail-on="${OPT.failOn}". Use critical|high|medium|low.`);
  process.exit(2);
}
const C = { critical: '\x1b[41m\x1b[97m', high: '\x1b[31m', medium: '\x1b[33m', low: '\x1b[36m', info: '\x1b[90m', ok: '\x1b[32m', r: '\x1b[0m', b: '\x1b[1m' };
const paint = (c, s) => (process.stdout.isTTY ? `${C[c]}${s}${C.r}` : s);

function findRoot() {
  const given = val('root');
  if (given) return path.resolve(given);
  for (const s of [process.cwd(), path.dirname(fileURLToPath(import.meta.url))]) {
    let d = s;
    for (let i = 0; i < 8; i++) {
      if (fs.existsSync(path.join(d, 'supabase')) && fs.existsSync(path.join(d, 'apps'))) return d;
      const p = path.dirname(d);
      if (p === d) break;
      d = p;
    }
  }
  return process.cwd();
}
const ROOT = findRoot();
const WEB = fs.existsSync(path.join(ROOT, 'apps', 'web')) ? path.join(ROOT, 'apps', 'web') : ROOT;
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

/** One definition of "local DB", used by --db AND --db-tests (db tests write data: never run them on a remote DB). */
const LOCAL_HOSTS = ['', 'localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal'];
function parseDbHost(u) {
  try { const x = new URL(u); return { host: x.hostname, sock: x.searchParams.get('host') || '' }; }
  catch {
    const m = String(u).match(/^postgres(?:ql)?:\/\/[^@/]*@\/[^?]*\?(?:.*&)?host=([^&]+)/);
    return m ? { host: '', sock: decodeURIComponent(m[1]) } : null;
  }
}
function isLocalDb(u) {
  const h = parseDbHost(u);
  return !!h && LOCAL_HOSTS.includes(h.host) && (!h.sock || h.sock.startsWith('/'));
}

let ALLOW = {
  anonExec: ['is_moderator'], authExec: [], rlsOff: [], ignoreIds: [],
  expectedStaff: undefined, expectedStaffIds: [], requireAdminMfa: true, expectedManualAccess: 0, expectedPlansActive: undefined,
  actionFilesReviewed: {}, publicRoutes: [], columnWriteOk: [], minTests: {}, requiredTags: [],
  negativeCaseFns: ['resolve_share_link', 'feed_for_you'], hash: {}, why: [],
  realtimeOk: [],
};
try {
  const a = JSON.parse(fs.readFileSync(path.join(WEB, 'scripts', 'security-audit.allow.json'), 'utf8'));
  const afr = Array.isArray(a.actionFilesReviewed) ? Object.fromEntries(a.actionFilesReviewed.map((p) => [p, null])) : (a.actionFilesReviewed || {});
  ALLOW = {
    ...ALLOW,
    anonExec: [...ALLOW.anonExec, ...(a.anonExec || [])], authExec: a.authExec || [], rlsOff: a.rlsOff || [], ignoreIds: a.ignoreIds || [],
    expectedStaff: a.expectedStaff, expectedStaffIds: a.expectedStaffIds || [], requireAdminMfa: a.requireAdminMfa ?? true,
    expectedManualAccess: a.expectedManualAccess ?? 0, expectedPlansActive: a.expectedPlansActive,
    actionFilesReviewed: afr, publicRoutes: a.publicRoutes || [], columnWriteOk: a.columnWriteOk || [],
    minTests: a.minTests || {}, requiredTags: a.requiredTags || [], negativeCaseFns: a.negativeCaseFns || ALLOW.negativeCaseFns,
    hash: a._hash || {}, why: Object.keys(a._why || {}),
    realtimeOk: a.realtimeOk || [],
  };
} catch { /* no allow file */ }

// ───────────────────────── helpers ─────────────────────────
const findings = [];
const checks = [];
const add = (id, sev, title, detail = '', files = []) => findings.push({ id, sev, title, detail, files: files.slice(0, 20), more: Math.max(0, files.length - 20) });
const ranCheck = (name, status = 'ran', note = '') => checks.push({ name, status, note });
const drop = (id) => { for (let i = findings.length - 1; i >= 0; i--) if (findings[i].id === id) findings.splice(i, 1); };
const sha = (s) => crypto.createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
const SEEN_TAGS = new Set();
const ACTION_HASHES = {};
const PROBE = { cron: [], webhook: [] };

function run(cmd, args, opts = {}) {
  const win = process.platform === 'win32';
  const a = win ? args.map((x) => (/[\s&|<>^"]/.test(x) ? `"${x.replace(/"/g, '\\"')}"` : x)) : args;
  return spawnSync(cmd, a, {
    cwd: opts.cwd || ROOT, encoding: 'utf8', timeout: opts.timeout || 10 * 60 * 1000, maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32', env: { ...process.env, ...(opts.env || {}) },
  });
}

const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.sql', '.toml', '.yml', '.yaml', '.md']);
const SKIP_DIR = /(^|\/)(node_modules|\.next|\.git|\.vercel|coverage|dist|\.turbo)(\/|$)/;
// testish: skipped by CODE checks. fixture: skipped by SECRET checks. Snippets and docs are NOT fixtures (that is where people paste secrets).
const IS_TESTISH = /(\.test\.|\.spec\.|vitest\.setup\.|\/tests\/|\/e2e\/|\/docs\/|__snapshots__|\/mocks\/|\/snippets\/|seed[^/]*\.sql$)/;
const IS_FIXTURE = /(\.test\.|\.spec\.|vitest\.setup\.|\/tests\/|\/e2e\/|__snapshots__|\/mocks\/|seed[^/]*\.sql$)/;
const SELF = /scripts\/security-audit\./;

function listFiles() {
  const g = run('git', ['ls-files', '-z', '-co', '--exclude-standard']);
  let names = [];
  if (g.status === 0 && g.stdout) names = g.stdout.split('\0').filter(Boolean);
  else {
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name); const r = rel(p);
        if (SKIP_DIR.test(r + '/')) continue;
        if (e.isDirectory()) walk(p); else names.push(r);
      }
    };
    walk(ROOT);
  }
  const out = [];
  for (const n of names) {
    if (SKIP_DIR.test(n) || SELF.test(n) || !TEXT_EXT.has(path.extname(n).toLowerCase())) continue;
    const abs = path.join(ROOT, n);
    try {
      const st = fs.statSync(abs);
      if (!st.isFile() || st.size > 1_500_000) continue;
      let text = fs.readFileSync(abs, 'utf8');
      if (text.includes('security-audit-ignore')) text = text.split('\n').map((l) => (l.includes('security-audit-ignore') ? '' : l)).join('\n');
      out.push({ rel: n, abs, text, testish: IS_TESTISH.test('/' + n), fixture: IS_FIXTURE.test('/' + n) });
    } catch { /* ignore */ }
  }
  return { files: out, usedGit: g.status === 0, tracked: g.status === 0 ? names : [] };
}
const lineOf = (t, i) => t.slice(0, i).split('\n').length;
const loc = (f, i) => `${f.rel}:${lineOf(f.text, i)}`;
const isCode = (f) => /\.(tsx?|jsx?|mjs|cjs)$/.test(f.rel);
const isSrc = (f) => f.rel.includes('/src/') || f.rel.startsWith('src/');
const HEAD = String.raw`^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*['"]`;
const isClientFile = (f) => new RegExp(HEAD + 'use client[\'"]').test(f.text);
const isServerActionFile = (f) => new RegExp(HEAD + 'use server[\'"]').test(f.text);
/** blank SQL comments but keep offsets/line numbers */
const blank = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/--[^\n]*/g, (m) => ' '.repeat(m.length));
const mask = (e) => e.replace(/^(.).*?(@.+)$/, '$1***$2');
/** "app/api/cron/x/route.ts" -> "/api/cron/x" (null for dynamic segments such as [locale]) */
const routePath = (f) => {
  const m = f.rel.match(/(?:^|\/)app\/(.*)\/route\.tsx?$/); if (!m) return null;
  const p = '/' + m[1].replace(/\([^)/]*\)\//g, '').replace(/\([^)/]*\)$/, '');
  return p.includes('[') ? null : p;
};

// ───────────────────────── 1) secrets / env / PII ─────────────────────────
const SECRET_PATTERNS = [
  { id: 'stripe-live', re: /\b[sr]k_live_[0-9A-Za-z]{20,}/g, sev: 'critical', name: 'Stripe LIVE secret key', skipTests: false },
  { id: 'stripe-test', re: /\bsk_test_[0-9A-Za-z]{20,}/g, sev: 'high', name: 'Stripe test secret key', skipTests: true },
  { id: 'stripe-whsec', re: /\bwhsec_[0-9A-Za-z]{20,}/g, sev: 'high', name: 'Stripe webhook secret', skipTests: true },
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g, sev: 'critical', name: 'Private key', skipTests: false },
  { id: 'aws', re: /\bAKIA[0-9A-Z]{16}\b/g, sev: 'high', name: 'AWS access key id', skipTests: true },
  { id: 'vapid', re: /(VAPID_PRIVATE_KEY|WEB_PUSH_PRIVATE)\w*\s*[:=]\s*['"][A-Za-z0-9_-]{30,}['"]/g, sev: 'high', name: 'VAPID private key', skipTests: true },
  { id: 'bearer', re: /\bBearer\s+(?!your_|<|\$\{|x{3})[A-Za-z0-9_\-.]{24,}/gi, sev: 'high', name: 'Hard-coded Bearer token (e.g. CRON_SECRET pasted into a snippet)', skipTests: false },
  { id: 'sql-secret', re: /(?:\bpassword\s+|create_secret\s*\(\s*)'(?!<|your|x{3}|change)[^'\s]{8,}'/gi, sev: 'high', name: 'Literal password / vault secret in SQL', skipTests: true },
];
const GENERIC = /\b\w*(SECRET|SERVICE_ROLE|PRIVATE_KEY|API_KEY|PASSWORD|TOKEN)\w*\s*[:=]\s*['"]([A-Za-z0-9_\-\/+=.]{16,})['"]/g;
const PLACEHOLDER = /example|your[_-]|xxx|changeme|placeholder|dummy|fake|sample|\*\*\*|<.+>|localhost/i;
const JWT = /eyJ[A-Za-z0-9_-]{15,}\.(eyJ[A-Za-z0-9_-]{15,})\.[A-Za-z0-9_-]{10,}/g;

function checkSecrets(files) {
  const hits = {};
  const push = (k, meta, where) => ((hits[k] ||= { meta, where: [] }).where.push(where));
  const emails = {};
  for (const f of files) {
    if (/package-lock\.json$|pnpm-lock/.test(f.rel)) continue;
    for (const p of SECRET_PATTERNS) { if (p.skipTests && f.fixture) continue; p.re.lastIndex = 0; for (const m of f.text.matchAll(p.re)) push(p.id, p, loc(f, m.index)); }
    if (!f.fixture) for (const m of f.text.matchAll(GENERIC)) {
      if (PLACEHOLDER.test(m[2]) || /process\.env|import\.meta/.test(m[0])) continue;
      push('generic', { sev: 'medium', name: 'hard-coded value that looks like a secret (review manually)' }, loc(f, m.index));
    }
    for (const m of f.text.matchAll(JWT)) {
      try {
        const pl = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
        if (pl.role === 'service_role' && pl.iss !== 'supabase-demo') push('jwt-service', { sev: 'critical', name: 'Supabase service_role JWT' }, loc(f, m.index));
      } catch { /* not a jwt */ }
    }
    for (const m of f.text.matchAll(/[A-Za-z0-9._%+-]+@(?:gmail|hotmail|outlook|yahoo|icloud|proton(?:mail)?)\.[a-z.]{2,}/gi)) (emails[mask(m[0])] ||= []).push(loc(f, m.index));
  }
  for (const [k, { meta, where }] of Object.entries(hits)) add(`SECRET-${k}`, meta.sev, `Found: ${meta.name}`, 'Never commit it; rotate the key immediately if real. Values are not printed.', where);
  const em = Object.entries(emails);
  if (em.length) add('PII-email', 'low', `Personal e-mail address committed (${em.length})`, 'Not a secret, but it is PII and identifies the admin account. Prefer a placeholder or an env variable.', em.flatMap(([k, w]) => w.map((x) => `${x}  ${k}`)));
  ranCheck('Secrets / PII in tracked source incl. snippets + docs (regex + service_role JWT)');
}

function checkEnvTracked({ tracked, usedGit }) {
  if (usedGit) {
    const bad = tracked.filter((n) => /(^|\/)\.env(\..+)?$/.test(n) && !/\.(example|sample|template)$/.test(n));
    if (bad.length) add('ENV-tracked', 'critical', '.env file is tracked or not ignored by git', 'If it was ever committed: remove from history and rotate every key inside. If only untracked: add it to .gitignore.', bad);
  }
  const gi = path.join(ROOT, '.gitignore');
  if (!/^\.env/m.test(fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '')) add('ENV-gitignore', 'high', '.gitignore has no .env* rule');
  ranCheck('.env not tracked / .gitignore');
}

// ───────────────────────── 2) client/server boundary ─────────────────────────
function checkBoundary(files) {
  const code = files.filter((f) => isCode(f) && isSrc(f) && !f.testish);
  const leakEnv = /process\.env\.(SUPABASE_SERVICE_ROLE\w*|STRIPE_SECRET\w*|STRIPE_WEBHOOK\w*|CRON_SECRET|VAPID_PRIVATE\w*|\w*PRIVATE\w*)/;
  const leak = [];
  for (const f of code) {
    if (!isClientFile(f)) continue;
    const imp = f.text.match(/from ['"][^'"]*(service-client|supabase\/admin)[^'"]*['"]/);
    const env = f.text.match(leakEnv);
    if (imp) leak.push(`${f.rel} -> imports ${imp[1]}`);
    if (env) leak.push(`${f.rel} -> ${env[0]}`);
  }
  if (leak.length) add('BOUNDARY-client-secret', 'critical', "'use client' file touches a server-only secret / service-role client", 'The value would ship to the browser.', leak);
  const missing = code.filter((f) => /(service-client|supabase\/admin)\.ts$/.test(f.rel) && !/['"]server-only['"]/.test(f.text)).map((f) => f.rel);
  if (missing.length) add('BOUNDARY-server-only', 'high', 'Service-role module lacks `import "server-only"`', 'An accidental client import would not fail the build.', missing);
  const pub = [];
  for (const f of files) for (const m of f.text.matchAll(/NEXT_PUBLIC_\w*(SECRET|SERVICE|PRIVATE|WEBHOOK|CRON|PASSWORD)\w*/g)) pub.push(`${loc(f, m.index)} ${m[0]}`);
  if (pub.length) add('BOUNDARY-next-public', 'critical', 'NEXT_PUBLIC_ variable with a secret-like name', 'NEXT_PUBLIC_* is inlined into the browser bundle.', pub);
  ranCheck('Client/server boundary (service-role, server-only, NEXT_PUBLIC_)');
}

// ───────────────────────── 3) code smells ─────────────────────────
function guardNames(files) {
  const names = new Set(['requireUser', 'requireAuth', 'requireStaff', 'requireAdmin', 'getAuthUser', 'getUser', 'assertStaff']);
  for (const f of files.filter((x) => /lib\/auth\/(guards|session|access)\.ts$/.test(x.rel) && !x.testish))
    for (const m of f.text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)) names.add(m[1]);
  return [...names];
}

function staticHtmlExpr(f, expr) {
  const e = expr.trim();
  if (/^(['"`])(?:(?!\1)[^\\$]|\\.)*\1$/.test(e) && !/\$\{/.test(e)) return true;
  const id = e.match(/^[A-Za-z_$][\w$]*$/)?.[0];
  if (id) {
    const d = f.text.match(new RegExp(`const\\s+${id.replace(/\$/g, '\\$')}\\s*=\\s*([\`'"])([\\s\\S]*?)\\1\\s*[;\\n]`));
    if (d && !/\$\{/.test(d[2])) return true;
  }
  return false;
}

/** Exported functions of a 'use server' file with the text of each body (to the next export). */
function exportedFns(text) {
  const hits = [...text.matchAll(/export\s+(?:async\s+function\s+(\w+)|const\s+(\w+)\s*=)/g)].map((m) => ({ name: m[1] || m[2], i: m.index }));
  return hits.map((h, k) => ({ name: h.name, body: text.slice(h.i, hits[k + 1]?.i ?? text.length) }));
}
/** Hash of an actions file + the relative modules it imports (one level). CRLF-normalised. */
function actionHash(f) {
  let t = f.text;
  for (const m of f.text.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const base = path.resolve(path.dirname(f.abs), m[1]);
    for (const c of [base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) if (fs.existsSync(c)) { t += `\n//${m[1]}\n${fs.readFileSync(c, 'utf8')}`; break; }
  }
  return sha(t);
}

function checkCode(files) {
  const code = files.filter((f) => isCode(f) && isSrc(f) && !f.testish);
  const guards = new RegExp(`\\b(${guardNames(files).join('|')})\\b|auth\\.uid|\\.auth\\.getUser`);
  const o = { html: [], htmlStatic: [], inner: [], innerStatic: [], ev: [], tls: [], session: [], redirect: [], actions: [], actionsDrift: [], actionsUnhashed: [], routes: [], meta: [], filt: [], ssrf: [] };
  const userInput = /searchParams|formData\s*\(|\.json\s*\(\s*\)|\bparams\b/;
  const ssrfSafe = /allowedHosts|allowlist|isPrivateIp|ssrf|assertPublicUrl/i;
  for (const f of code) {
    for (const m of f.text.matchAll(/dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*([^}]+)\}\}/g)) {
      const safeLib = /sanitize|DOMPurify|escapeHtml/i.test(f.text) || /application\/ld\+json/.test(f.text);
      (staticHtmlExpr(f, m[1]) || safeLib ? o.htmlStatic : o.html).push(loc(f, m.index));
    }
    for (const m of f.text.matchAll(/\.(innerHTML|outerHTML)\s*=(?!=)\s*([^;\n]*)/g)) {
      const v = m[2].trim().replace(/\/\/.*$/, '').trim();
      if (/^(''|""|``)$/.test(v)) continue;           // clearing a node is harmless
      (/^(['"`])[^$]*\1$/.test(v) ? o.innerStatic : o.inner).push(loc(f, m.index));
    }
    for (const m of f.text.matchAll(/(?<![\w.])eval\s*\(|new Function\s*\(/g)) o.ev.push(loc(f, m.index));
    for (const m of f.text.matchAll(/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/g)) o.tls.push(loc(f, m.index));
    if (!isClientFile(f)) for (const m of f.text.matchAll(/auth\.getSession\s*\(/g)) o.session.push(loc(f, m.index));
    if (!/safe-next|safeNext|safeRedirect/.test(f.text))
      for (const m of f.text.matchAll(/get\(\s*['"](next|redirect|redirectTo|returnTo|return_to)['"]\s*\)|searchParams\.(next|redirect|redirectTo)/g)) o.redirect.push(loc(f, m.index));
    // authorization decided from a claim the user can edit (user_metadata); app_metadata is the safe one
    for (const m of f.text.matchAll(/user_metadata\??\.(?:role|is_admin|plan|admin|tier)\b|user_metadata\??\[\s*['"](?:role|is_admin|plan)['"]/g)) o.meta.push(loc(f, m.index));
    // PostgREST filter injection: .or(`...${x}...`) / .filter(`...${x}...`)
    for (const m of f.text.matchAll(/\.(?:or|filter)\(\s*`[^`]*\$\{/g)) o.filt.push(loc(f, m.index));
    // SSRF heuristic: server file that reads user input and fetches a non-literal URL without an allow-list
    if (!isClientFile(f) && userInput.test(f.text) && !ssrfSafe.test(f.text))
      for (const m of f.text.matchAll(/\bfetch\(\s*(?:`(?!\$\{(?:process\.env|env\b|BASE|base))[^`]*\$\{|[A-Za-z_][\w.]*\s*[,)])/g)) o.ssrf.push(loc(f, m.index));
    // server actions: ANY 'use server' file, checked per exported function, reviewed files pinned by hash
    if (isServerActionFile(f)) {
      const fns = exportedFns(f.text);
      const unguarded = (fns.length ? fns.filter((x) => !guards.test(x.body)).map((x) => x.name) : (guards.test(f.text) ? [] : ['(whole file)']));
      if (unguarded.length) {
        const h = actionHash(f);
        ACTION_HASHES[f.rel.replace(/^.*?src\//, '')] = h;
        const key = Object.keys(ALLOW.actionFilesReviewed).find((p) => f.rel.endsWith(p));
        if (!key) o.actions.push(`${f.rel}: ${unguarded.join(', ')}`);
        else if (!ALLOW.actionFilesReviewed[key]) o.actionsUnhashed.push(f.rel);
        else if (ALLOW.actionFilesReviewed[key] !== h) o.actionsDrift.push(f.rel);
      }
    }
    // API routes with no recognisable guard (cron + stripe webhook have their own checks)
    if (/(^|\/)app\/(?:.*\/)?api\/.+\/route\.tsx?$/.test(f.rel) && !/api\/(cron|stripe\/webhook)\//.test(f.rel) && !guards.test(f.text) && !ALLOW.publicRoutes.some((p) => f.rel.includes(p))) o.routes.push(f.rel);
  }
  if (o.html.length) add('XSS-dangerouslySetInnerHTML', 'medium', 'dangerouslySetInnerHTML with a non-constant value', 'If any part comes from users (article/bio/support text) it must be sanitized server-side (SEC-01).', o.html);
  if (o.htmlStatic.length) add('XSS-dangerouslySetInnerHTML-static', 'info', 'dangerouslySetInnerHTML with a constant / JSON-LD / sanitized value', 'Looks safe. Note: CSP script-src has unsafe-inline, so inline scripts are allowed anyway.', o.htmlStatic);
  if (o.inner.length) add('XSS-innerHTML', 'medium', '.innerHTML / .outerHTML assigned a dynamic value', '', o.inner);
  if (o.innerStatic.length) add('XSS-innerHTML-static', 'info', '.innerHTML assigned a constant string', '', o.innerStatic);
  if (o.ev.length) add('CODE-eval', 'high', 'eval / new Function used', '', o.ev);
  if (o.tls.length) add('TLS-disabled', 'high', 'TLS certificate verification disabled', '', o.tls);
  if (o.session.length) add('AUTH-getSession-server', 'medium', 'auth.getSession() on the server', 'getSession reads the cookie without verifying it with Supabase Auth; use getUser() for authorization decisions (plan F-NEW-12).', o.session);
  if (o.redirect.length) add('REDIRECT-unsafe-next', 'medium', 'next/redirect read from the query without safe-next', 'Open-redirect risk.', o.redirect);
  if (o.meta.length) add('AUTH-user-metadata-authz', 'high', 'Authorization read from user_metadata', 'Users can edit user_metadata themselves. Use app_metadata or the users.role column.', o.meta);
  if (o.filt.length) add('INJ-postgrest-filter', 'medium', '.or()/.filter() built from a template string with ${...}', 'PostgREST filter injection: a value containing , or ) can add conditions. Validate/escape the value or use the typed builders.', o.filt);
  if (o.ssrf.length) add('SSRF-review', 'low', 'Server fetch() of a non-literal URL in a file that reads user input', 'If any part of the URL is user-controlled, add a host allow-list and block private IPs.', o.ssrf);
  if (o.actions.length) add('AUTHZ-actions-review', 'low', "Server actions with no recognisable auth guard (per exported function)", `Guard names learned from lib/auth/*: ${guardNames(files).slice(0, 8).join(', ')}... Review each, then record it in "actionFilesReviewed" (run --print-hashes). Confirm RLS covers them and no user id is trusted from arguments (SEC-03).`, o.actions);
  if (o.actionsUnhashed.length) add('AUTHZ-action-unhashed', 'medium', 'Reviewed server-action file has no hash recorded', 'Run --print-hashes and store the hash in "actionFilesReviewed" (object path -> hash).', o.actionsUnhashed);
  if (o.actionsDrift.length) add('AUTHZ-action-drift', 'high', 'Reviewed server-action file (or a module it imports) changed since the review', 'The review said "wraps queries.ts and queries check getCurrentUserId()". Re-read the code, then update the hash.', o.actionsDrift);
  if (o.routes.length) add('AUTHZ-routes-review', 'low', 'API routes with no recognisable auth guard', 'Fine for public endpoints. List them in "publicRoutes" once reviewed.', o.routes);
  ranCheck('Code patterns (XSS sinks, eval, TLS, getSession, open redirect, user_metadata, filter injection, SSRF, server actions, API routes) in src/');
}

// ───────────────────────── 4) stripe / cron ─────────────────────────
function checkRoutes(files) {
  const wh = files.filter((f) => /api\/stripe\/webhook\/route\.ts$|subscription\/lib\/webhook\.ts$/.test(f.rel) && !f.testish);
  if (wh.length) {
    const all = wh.map((f) => f.text).join('\n'); const p = [];
    if (!/constructEvent(Async)?\s*\(/.test(all)) p.push('no stripe.webhooks.constructEvent (signature not verified)');
    if (!/stripe-signature/i.test(all)) p.push('stripe-signature header not read');
    if (!/\.text\s*\(\)|arrayBuffer\s*\(\)/.test(all)) p.push('raw body (.text()/.arrayBuffer()) not read');
    if (p.length) add('STRIPE-webhook-signature', 'critical', 'Stripe webhook may not verify the signature', p.join(' · '), wh.map((f) => f.rel));
    for (const f of wh) { const rp = routePath(f); if (rp) PROBE.webhook.push(rp); }
  }
  const crons = files.filter((f) => /api\/cron\/.+\/route\.ts$/.test(f.rel) && !f.testish);
  for (const f of crons) { const rp = routePath(f); if (rp) PROBE.cron.push(rp); }
  const bad = crons.filter((f) => !(/CRON_SECRET/.test(f.text) && /authorization/i.test(f.text))).map((f) => f.rel);
  if (bad.length) add('CRON-auth', 'high', 'Cron route does not check Authorization: Bearer CRON_SECRET', 'Anyone could trigger it.', bad);
  // fail-open: `header !== `Bearer ${process.env.CRON_SECRET}`` passes with "Bearer undefined" when the env var is missing
  const open = crons.filter((f) => /Bearer\s*\$\{/.test(f.text) && !/!\s*(?:process\.env\.CRON_SECRET|\w*secret\w*)\b/i.test(f.text)).map((f) => f.rel);
  if (open.length) add('CRON-fail-open', 'high', 'Cron route compares against `Bearer ${CRON_SECRET}` without refusing when the secret is unset', 'If CRON_SECRET is missing the expected value becomes "Bearer undefined" and anyone who sends it gets in. Add `if (!secret) return 500/401` first.', open);
  const cmp = crons.filter((f) => /(!==?|===?)\s*`?Bearer|authorization['"]?\)?\s*!==?/.test(f.text) && !/timingSafeEqual/.test(f.text)).map((f) => f.rel);
  if (cmp.length) add('CRON-timing', 'low', 'CRON_SECRET compared with ===/!==', 'Use crypto.timingSafeEqual on equal-length buffers.', cmp);
  ranCheck(`Stripe webhook + cron routes (${crons.length} cron)`);
}

// ───────────────────────── 5) SQL: static analysis ─────────────────────────
const splitTop = (s) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(' || ch === '[') d++; if (ch === ')' || ch === ']') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
const argc = (a) => (a.trim() === '' ? 0 : splitTop(a).length);
const normName = (n) => n.replace(/"/g, '').replace(/^public\./i, '').toLowerCase();
const roleSet = (s) => s.toLowerCase().replace(/with\s+grant\s+option|cascade|restrict/g, '').split(',').map((x) => x.trim()).filter(Boolean);

/** Replays CREATE/ALTER/DROP FUNCTION + GRANT/REVOKE + ALTER DEFAULT PRIVILEGES in migration order to get the *final* ACL. */
function simulateFunctions(mig) {
  const fns = new Map();
  const dflt = { public: false, anon: false, authenticated: false };      // default-ACL revoked yet?
  const createRe = /create\s+(?:or\s+replace\s+)?function\s+((?:"?\w+"?\.)?"?\w+"?)\s*\(([\s\S]*?)\)\s*returns[\s\S]*?\bas\s+(?:\$|')/gi;
  const defRe = /alter\s+default\s+privileges\b[^;]*?\brevoke\s+(?:all|execute)\s+on\s+functions\s+from\s+([^;]+);/gi;
  const aclRe = /\b(grant|revoke)\s+(all|execute)(?:\s+privileges)?\s+on\s+function\s+([\s\S]*?)\s+(to|from)\s+([^;]+);/gi;
  const allRe = /\b(grant|revoke)\s+(all|execute)(?:\s+privileges)?\s+on\s+all\s+functions\s+in\s+schema\s+(\w+)\s+(to|from)\s+([^;]+);/gi;
  const altRe = /alter\s+function\s+((?:"?\w+"?\.)?"?\w+"?)\s*\(([^)]*)\)\s+([^;]+);/gi;
  const dropRe = /drop\s+function\s+(?:if\s+exists\s+)?((?:"?\w+"?\.)?"?\w+"?)\s*\(([^)]*)\)/gi;
  const apply = (fn, verb, roles) => { const v = verb === 'grant'; for (const r of roles) { if (r === 'public') fn.pub = v; else if (r === 'anon') fn.anon = v; else if (r === 'authenticated') fn.auth = v; else if (r === 'service_role') fn.svc = v; } };
  const keyOf = (n, a) => `${normName(n)}/${argc(a)}`;
  for (const f of mig) {
    const t = blank(f.text); const ev = [];
    for (const m of t.matchAll(createRe)) ev.push({ i: m.index, k: 'create', m });
    for (const m of t.matchAll(defRe)) ev.push({ i: m.index, k: 'def', m });
    for (const m of t.matchAll(aclRe)) ev.push({ i: m.index, k: 'acl', m });
    for (const m of t.matchAll(allRe)) ev.push({ i: m.index, k: 'all', m });
    for (const m of t.matchAll(altRe)) ev.push({ i: m.index, k: 'alter', m });
    for (const m of t.matchAll(dropRe)) ev.push({ i: m.index, k: 'drop', m });
    ev.sort((a, b) => a.i - b.i);
    for (const e of ev) {
      const m = e.m;
      if (e.k === 'create') {
        const key = keyOf(m[1], m[2]); const hdr = m[0];
        const prev = fns.get(key);
        const rec = prev || { name: normName(m[1]), pub: !dflt.public, anon: !dflt.anon, auth: !dflt.authenticated, svc: true };
        Object.assign(rec, { args: m[2], definer: /security\s+definer/i.test(hdr), trigger: /returns\s+trigger/i.test(hdr), hasPath: /set\s+search_path/i.test(hdr), file: f.rel, at: lineOf(f.text, e.i) });
        fns.set(key, rec);
      } else if (e.k === 'def') {
        const r = roleSet(m[1]); if (r.includes('public')) dflt.public = true; if (r.includes('anon')) dflt.anon = true; if (r.includes('authenticated')) dflt.authenticated = true;
      } else if (e.k === 'acl') {
        const roles = roleSet(m[5]);
        for (const item of splitTop(m[3])) { const mm = item.match(/^((?:"?\w+"?\.)?"?\w+"?)\s*\(([\s\S]*)\)$/); const fn = mm && fns.get(keyOf(mm[1], mm[2])); if (fn) apply(fn, m[1].toLowerCase(), roles); }
      } else if (e.k === 'all') {
        if (m[3].toLowerCase() === 'public') for (const fn of fns.values()) apply(fn, m[1].toLowerCase(), roleSet(m[5]));
      } else if (e.k === 'alter') {
        const fn = fns.get(keyOf(m[1], m[2])); if (fn) { if (/search_path/i.test(m[3])) fn.hasPath = true; if (/security\s+definer/i.test(m[3])) fn.definer = true; if (/security\s+invoker/i.test(m[3])) fn.definer = false; }
      } else if (e.k === 'drop') fns.delete(keyOf(m[1], m[2]));
    }
  }
  return fns;
}

function checkSql(files) {
  const mig = files.filter((f) => /supabase\/migrations\/.+\.sql$/.test(f.rel)).sort((a, b) => a.rel.localeCompare(b.rel));
  if (!mig.length) { ranCheck('SQL migrations', 'skipped', 'supabase/migrations not found'); return; }
  const txt = mig.map((f) => blank(f.text)).join('\n');

  // 5.1 functions: replay final ACL
  const fns = simulateFunctions(mig);
  const trusting = /\bp_(user|actor|author|owner|uid|target|member|profile|account)\w*\b|\b\w*user_id\b|\b\w*_uid\b/i;
  const noPath = [], anonDef = [], anonDefUser = [], authUser = []; let anonTotal = 0;
  for (const fn of fns.values()) {
    const anon = fn.pub || fn.anon, auth = fn.pub || fn.auth, tag = `${fn.file}:${fn.at} ${fn.name}(${fn.args.replace(/\s+/g, ' ').trim()})`;
    if (anon && !fn.trigger) anonTotal++;
    if (fn.trigger || !fn.definer) continue;
    if (!fn.hasPath) noPath.push(tag);
    if (anon && !ALLOW.anonExec.includes(fn.name)) (trusting.test(fn.args) ? anonDefUser : anonDef).push(tag);
    if (auth && !anon && trusting.test(fn.args) && !ALLOW.authExec.includes(fn.name)) authUser.push(tag);
  }
  if (noPath.length) add('SQL-definer-search_path', 'high', 'SECURITY DEFINER function without a fixed search_path (final state)', 'search_path hijack risk (plan §10.3).', noPath);
  if (anonDefUser.length) add('SQL-definer-anon-exec-user-arg', 'high', 'anon can execute a SECURITY DEFINER function that takes a user/actor id', 'Caller can impersonate anyone (see F-NEW-49). Revoke from PUBLIC and anon.', anonDefUser);
  if (anonDef.length) add('SQL-definer-anon-exec', 'medium', 'anon can execute a SECURITY DEFINER function (final ACL after all migrations)', 'Intended? Add the name to security-audit.allow.json "anonExec" if yes. Confirm on the live DB with --db.', anonDef);
  if (authUser.length) add('SQL-definer-auth-exec-user-arg', 'high', 'authenticated can execute a SECURITY DEFINER function that trusts a user id argument', 'Must use auth.uid() instead, or be service_role only.', authUser);
  add('SQL-rpc-surface', 'info', `${anonTotal} non-trigger functions are executable by anon after replaying all migrations`, 'Includes SECURITY INVOKER helpers. Use --db for the authoritative list.');

  // 5.2 RLS (static, heuristic)
  const created = new Set(), enabled = new Set();
  for (const m of txt.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:(\w+)\.)?"?(\w+)"?/gi)) if (!m[1] || m[1].toLowerCase() === 'public') created.add(m[2].toLowerCase());
  for (const m of txt.matchAll(/alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?(?:public\.)?"?(\w+)"?\s+enable\s+row\s+level\s+security/gi)) enabled.add(m[1].toLowerCase());
  const dynamic = /execute\s+format\s*\([^;]*enable\s+row\s+level\s+security|enable\s+row\s+level\s+security[^;]*%I/i.test(txt);
  const noRls = [...created].filter((t) => !enabled.has(t) && !ALLOW.rlsOff.includes(t));
  if (noRls.length) add('SQL-rls-static', dynamic ? 'low' : 'high',
    `${noRls.length} public tables with no literal ENABLE ROW LEVEL SECURITY in migrations`,
    dynamic ? 'RLS is also enabled dynamically (EXECUTE format(...)), so this list is likely false positives. Run --db for the authoritative pg_class.relrowsecurity check.' : 'Enable RLS or confirm on the live DB (--db).', noRls);
  const off = []; for (const m of txt.matchAll(/disable\s+row\s+level\s+security/gi)) off.push(`line ${lineOf(txt, m.index)}`);
  if (off.length) add('SQL-rls-disabled', 'high', 'DISABLE ROW LEVEL SECURITY statement found', '', off);

  // 5.3 policies with (true)
  const pol = [];
  for (const f of mig) for (const m of blank(f.text).matchAll(/create\s+policy[\s\S]*?;/gi)) {
    const p = m[0];
    if (/(using|with\s+check)\s*\(\s*true\s*\)/i.test(p)) {
      const sel = /for\s+select/i.test(p); const toAnon = /\bto\s+(anon|public)\b/i.test(p) || !/\bto\s+\w+/i.test(p);
      pol.push({ w: `${f.rel}:${lineOf(f.text, m.index)}`, sev: sel ? 'low' : toAnon ? 'high' : 'medium' });
    }
  }
  for (const sev of ['high', 'medium', 'low']) { const ws = pol.filter((p) => p.sev === sev).map((p) => p.w); if (ws.length) add(`SQL-policy-true-${sev}`, sev, sev === 'low' ? 'Policies with USING (true) on SELECT (lookup tables?)' : 'Write policy with USING/WITH CHECK (true)', sev === 'low' ? 'Confirm these tables are meant to be world-readable.' : 'Writable by too many roles.', ws); }

  // 5.4 column-level SELECT grants on articles: new columns become unreadable
  const hideIdx = mig.findIndex((f) => /revoke\s+select\s+on\s+public\.articles\s+from\s+anon/i.test(blank(f.text)));
  if (hideIdx >= 0) {
    const grantTxt = mig.slice(hideIdx + 1).map((f) => blank(f.text)).join('\n');
    const miss = [];
    for (const f of mig.slice(hideIdx + 1)) for (const m of blank(f.text).matchAll(/alter\s+table\s+(?:if\s+exists\s+)?public\.articles\b([\s\S]*?);/gi))
      for (const c of m[1].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi))
        if (!new RegExp(`grant\\s+select\\s*\\([^)]*\\b${c[1]}\\b[^)]*\\)\\s+on\\s+public\\.articles`, 'i').test(grantTxt)) miss.push(`${f.rel}:${lineOf(f.text, m.index)} column ${c[1]}`);
    if (miss.length) add('SQL-column-grant-missing', 'medium', 'articles column added after the column-level SELECT lockdown without GRANT SELECT (col)', 'anon/authenticated will get "permission denied for table articles" when selecting it (see 20261121000005).', miss);
  }

  // 5.5 environment coupling / seed safety
  const host = [];
  for (const f of mig) for (const m of blank(f.text).matchAll(/https:\/\/[a-z0-9]{20}\.supabase\.co/g)) host.push(loc(f, m.index));
  if (host.length) add('HOST-hardcoded', 'low', 'Hard-coded Supabase project host inside migrations', 'Ties migrations to one environment. Not a secret. Later migrations may have moved it to app_config.storage_public_base.', host);
  const seeds = files.filter((f) => /supabase\/seed[^/]*\.sql$|supabase\/.*seed.*\.sql$/.test(f.rel) && !/snippets\//.test(f.rel));
  const adminSeed = seeds.filter((f) => /seed\.example\.test/.test(f.text) && /'admin'/.test(f.text)).map((f) => f.rel);
  if (adminSeed.length) add('SEED-admin-account', 'medium', 'Seed script creates an admin account (@seed.example.test)', 'The project already had to clean these off a live DB (01_seed_cleanup). Guard the seed (refuse unless local) and keep [db.seed] disabled for remote.', adminSeed);

  // 5.6 config.toml
  const cfg = files.find((f) => /supabase\/config\.toml$/.test(f.rel));
  if (cfg) {
    const pw = cfg.text.match(/minimum_password_length\s*=\s*(\d+)/);
    if (pw && +pw[1] < 8) add('SUPA-pw-length', 'low', `minimum_password_length = ${pw[1]} (< 8)`, 'Local only; verify on the hosted project.', [cfg.rel]);
    if (/enable_confirmations\s*=\s*false/.test(cfg.text)) add('SUPA-email-confirm', 'low', 'email confirmation disabled in config.toml', 'Verify hosted setting.', [cfg.rel]);
  }
  ranCheck(`SQL static (${mig.length} migrations, ${fns.size} functions replayed, ${created.size} tables)`);
}

// ───────────────────────── 6) header config ─────────────────────────
function checkHeadersConfig(files) {
  const src = files.filter((f) => /(^|\/)(next\.config\.m?[jt]s|vercel\.json|middleware\.ts)$/.test(f.rel));
  if (!src.length) { add('HDR-config-missing', 'info', 'next.config / vercel.json / middleware not found'); return; }
  const text = src.map((f) => f.text).join('\n'); const names = src.map((f) => f.rel);
  const enforced = /['"]Content-Security-Policy['"]/i.test(text);
  const reportOnly = /Content-Security-Policy-Report-Only/i.test(text);
  if (!enforced && !reportOnly) add('HDR-csp-missing', 'medium', 'No Content-Security-Policy configured', 'Limits XSS impact (SEC-04).', names);
  else if (!enforced) add('HDR-csp-report-only', 'medium', 'CSP is Report-Only: nothing is enforced', 'Switch CSP_HEADER to "Content-Security-Policy" after a clean observation period. Note frame-ancestors is ignored in Report-Only mode.', names);
  if (/script-src[^`"\n]*'unsafe-inline'/.test(text)) add('HDR-csp-unsafe-inline', 'low', "CSP script-src allows 'unsafe-inline'", 'Weakens XSS protection. Consider nonces (Next supports them via middleware) once enforcing.', names);
  if (!/x-frame-options/i.test(text) && !(enforced && /frame-ancestors/i.test(text))) add('HDR-clickjacking', 'medium', 'No enforced anti-framing header', 'Add X-Frame-Options: DENY (or enforce CSP frame-ancestors).', names);
  if (!/x-content-type-options/i.test(text)) add('HDR-nosniff', 'low', 'X-Content-Type-Options missing', '', names);
  if (!/referrer-policy/i.test(text)) add('HDR-referrer', 'low', 'Referrer-Policy missing', '', names);
  if (!/strict-transport-security/i.test(text)) add('HDR-hsts', 'low', 'Strict-Transport-Security missing', '', names);
  if (!/poweredByHeader\s*:\s*false/.test(text)) add('HDR-powered-by', 'low', 'X-Powered-By is not disabled', 'Add `poweredByHeader: false` to next.config.mjs.', names);
  if (/hostname\s*:\s*['"]\*\*?['"]/.test(text)) add('HDR-image-wildcard', 'medium', "next.config images.remotePatterns allows hostname '**'", 'The image optimizer becomes an open proxy / SSRF surface. List the real hosts.', names);
  ranCheck('Security headers in next.config / vercel.json / middleware');
}

// ───────────────────────── 7) dependency audit ─────────────────────────
/** Fallback when gitleaks is missing: pickaxe the whole history for the same shapes the working-tree scan looks for. */
function historyScan() {
  const pats = [
    ['Bearer token', 'Bearer[[:space:]]+[A-Za-z0-9_.-]{24,}'],
    ['Stripe live key', '[sr]k_live_[0-9A-Za-z]{20,}'],
    ['Stripe webhook secret', 'whsec_[0-9A-Za-z]{20,}'],
    ['Private key block', 'BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY'],
    ['VAPID private key', 'VAPID_PRIVATE[A-Z_]*[[:space:]]*[:=]'],
  ];
  const hits = [];
  for (const [name, re] of pats) {
    const r = run('git', ['log', '--all', '--format=%h', '-n', '15', `-G${re}`], { timeout: 3 * 60 * 1000 });
    if (r.status === 0 && r.stdout.trim()) hits.push(`${name}: commits ${r.stdout.trim().split(/\s+/).join(' ')}`);
  }
  if (hits.length) add('HIST-secret-pattern', 'high', 'Secret-shaped text appears in git history', 'Review each commit (git show <sha>). Placeholders also match; if real, rotate the secret: deleting the file now does not remove it from history. Install gitleaks for precise results.', hits);
  ranCheck('Git history pattern scan (fallback, gitleaks not installed)');
}

function checkAudit() {
  if (!OPT.audit) { ranCheck('Dependency audit', 'skipped', '--skip-audit'); return; }
  const dir = [ROOT, WEB].find((d) => fs.existsSync(path.join(d, 'package-lock.json')) || fs.existsSync(path.join(d, 'pnpm-lock.yaml')));
  if (!dir) { ranCheck('Dependency audit', 'skipped', 'no lockfile'); add('DEPS-no-lock', 'medium', 'No lockfile found'); return; }
  const pnpm = fs.existsSync(path.join(dir, 'pnpm-lock.yaml'));
  const r = pnpm ? run('pnpm', ['audit', '--prod', '--json'], { cwd: dir }) : run('npm', ['audit', '--omit=dev', '--json'], { cwd: dir });
  let j; try { j = JSON.parse(r.stdout); } catch { /* */ }
  if (!j || j.error) { ranCheck('Dependency audit', 'failed', String(j?.error?.summary || r.stderr || 'could not parse output (offline?)').slice(0, 200)); }
  else {
    const v = j.metadata?.vulnerabilities || {}; const vulns = j.vulnerabilities || {};
    const sevMap = { critical: 'critical', high: 'high', moderate: 'medium', low: 'low' };
    for (const [k, sev] of Object.entries(sevMap)) {
      if (!v[k]) continue;
      const adv = new Map();
      for (const x of Object.values(vulns)) {
        if (x.severity !== k) continue;
        for (const via of x.via || []) if (typeof via === 'object' && via.url) adv.set(via.url, `${via.title} [${via.name}] ${via.url}`);
      }
      const fixes = new Set(Object.values(vulns).filter((x) => x.severity === k).map((x) => (typeof x.fixAvailable === 'object' ? `${x.fixAvailable.name}@${x.fixAvailable.version}${x.fixAvailable.isSemVerMajor ? ' (major)' : ''}` : x.fixAvailable ? 'npm audit fix' : 'no fix yet')));
      add(`DEPS-${k}`, sev, `${v[k]} production dependency finding(s) at ${k} level (${adv.size} distinct advisories)`, `Suggested fixes: ${[...fixes].slice(0, 6).join(', ')}`, adv.size ? [...adv.values()] : Object.values(vulns).filter((x) => x.severity === k).map((x) => x.name));
    }
    ranCheck(`Dependency audit (${pnpm ? 'pnpm' : 'npm'}) @ ${rel(dir) || '.'}  [note: npm counts packages bundled by Next, e.g. postcss, as prod]`);
  }
  const gl = run('gitleaks', ['version']);
  if (gl.status === 0) {
    const tmp = path.join(os.tmpdir(), `gitleaks-${Date.now()}.json`);
    run('gitleaks', ['detect', '--source', ROOT, '--no-banner', '--report-format', 'json', '--report-path', tmp]);
    let leaks = []; try { leaks = JSON.parse(fs.readFileSync(tmp, 'utf8')); } catch { /* */ }
    if (leaks.length) add('GITLEAKS', 'high', `gitleaks: ${leaks.length} finding(s) incl. git history`, 'Values not shown.', leaks.map((l) => `${l.File}:${l.StartLine} ${l.RuleID}`));
    ranCheck('gitleaks (incl. history)');
  } else {
    add('HIST-gitleaks-missing', 'low', 'gitleaks not installed: git history is only pattern-scanned', 'winget/scoop/brew install gitleaks for a real history scan. A secret that was ever committed stays valid until rotated.');
    if (usedGitGlobal) historyScan(); else ranCheck('gitleaks', 'skipped', 'not installed and not a git checkout');
  }
}
let usedGitGlobal = false;


// ───────────────────────── 8) live DB checks ─────────────────────────
const IDENTITY_RE = String.raw`(auth\.uid\(|auth\.jwt\(|auth\.role\(|request\.jwt|is_admin\(|is_moderator\(|_guard\(|getCurrentUserId)`;
const SENSITIVE_COLS = '^(role|is_admin|is_staff|deleted_at|[a-z_]*_count|price[a-z_]*|plan[a-z_]*|status|[a-z_]*verified|needs_review|balance|credits|stripe_[a-z_]*|provider[a-z_]*|[a-z_]*_by|author_id|user_id|owner_id)$';

async function checkDb() {
  if (!OPT.db) { ranCheck('Live DB checks', 'skipped', 'use --db'); return; }
  let Client;
  try { Client = createRequire(path.join(WEB, 'package.json'))('pg').Client; } catch { ranCheck('Live DB checks', 'failed', '`pg` not found: run `pnpm install` in apps/web'); return; }
  const hp = parseDbHost(OPT.dbUrl);
  if (!hp) { ranCheck('Live DB checks', 'failed', 'invalid DB URL'); return; }
  const host = hp.host || hp.sock;
  const local = isLocalDb(OPT.dbUrl);
  if (!local && !OPT.allowRemote) { ranCheck('Live DB checks', 'skipped', `refusing non-local host "${host}" (add --allow-remote for read-only checks)`); return; }
  const db = new Client({ connectionString: OPT.dbUrl, connectionTimeoutMillis: 8000 });
  try { await db.connect(); } catch (e) { ranCheck('Live DB checks', 'failed', `cannot connect to ${host}: ${String(e.message).slice(0, 120)}`); return; }
  // remote = read only, enforced by the server for this session (use a SELECT-only role as well)
  if (!local) { try { await db.query('set default_transaction_read_only = on'); } catch { /* */ } }
  const where = local ? 'local' : `REMOTE ${host}`;
  /** optional:true -> a missing table/extension is "skipped", not "failed" (a failed check turns the run red) */
  const q = async (name, sql, fn, o = {}) => {
    try { fn((await db.query(sql, o.params)).rows); ranCheck(`DB: ${name} (${where})`); }
    catch (e) { ranCheck(`DB: ${name}`, o.optional ? 'skipped' : 'failed', String(e.message).slice(0, 140)); try { await db.query('rollback'); } catch { /* */ } }
  };
  const exempt = new Set([...ALLOW.anonExec, ...ALLOW.authExec, ...ALLOW.why]);

  for (const id of ['SQL-rls-static', 'SQL-definer-search_path', 'SQL-definer-anon-exec-user-arg', 'SQL-definer-anon-exec', 'SQL-definer-auth-exec-user-arg']) drop(id);
  await q('RLS enabled on every public table', `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity order by 1`,
    (r) => { const t = r.map((x) => x.relname).filter((x) => !ALLOW.rlsOff.includes(x)); if (t.length) add('DB-rls-off', 'critical', `${t.length} public table(s) WITHOUT row level security`, 'Any role with table privileges can read/write all rows.', t); });
  await q('SECURITY DEFINER without search_path', `select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`,
    (r) => { if (r.length) add('DB-definer-search_path', 'high', `${r.length} SECURITY DEFINER function(s) without search_path`, '', r.map((x) => x.sig)); });
  await q('SECURITY DEFINER callable by anon/authenticated', `select p.oid::regprocedure::text sig, p.proname, pg_get_function_arguments(p.oid) args, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') auth from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.prosecdef and p.prorettype <> 'trigger'::regtype`,
    (r) => {
      const t = /\bp_(user|actor|author|owner|uid|target|member|profile|account)\w*\b|\b\w*user_id\b|\b\w*_uid\b/i;
      const a = r.filter((x) => x.anon && !ALLOW.anonExec.includes(x.proname));
      const au = a.filter((x) => t.test(x.args)); const am = a.filter((x) => !t.test(x.args));
      const cu = r.filter((x) => x.auth && !x.anon && t.test(x.args) && !ALLOW.authExec.includes(x.proname));
      if (au.length) add('DB-definer-anon-exec-user-arg', 'critical', 'LIVE: anon can execute a SECURITY DEFINER function that takes a user id', 'Impersonation risk (F-NEW-49).', au.map((x) => x.sig));
      if (am.length) add('DB-definer-anon-exec', 'high', 'LIVE: anon can execute SECURITY DEFINER functions', 'Intended? Add to allow file "anonExec" if yes.', am.map((x) => x.sig));
      if (cu.length) add('DB-definer-auth-exec-user-arg', 'high', 'LIVE: authenticated can execute SECURITY DEFINER functions that take a user id', 'Check each one derives identity from auth.uid().', cu.map((x) => x.sig));
    });
  // body check: callable definer function whose body never looks at the caller (catches admin_foo that forgot is_admin())
  await q('SECURITY DEFINER callable by clients with no identity check in the body',
    String.raw`select p.oid::regprocedure::text sig, p.proname n from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.prosecdef and p.prorettype <> 'trigger'::regtype and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')) and p.prosrc !~* '${IDENTITY_RE}'`,
    (r) => {
      const bad = r.filter((x) => !exempt.has(x.n));
      const adm = bad.filter((x) => x.n.startsWith('admin_')), oth = bad.filter((x) => !x.n.startsWith('admin_'));
      if (adm.length) add('DB-admin-fn-no-check', 'critical', 'LIVE: admin_* function callable by clients whose body has no auth.uid()/is_admin()/guard call', 'Any signed-in user (or anon) may be able to run an admin action. Read the body.', adm.map((x) => x.sig));
      if (oth.length) add('DB-definer-no-identity', 'high', 'LIVE: SECURITY DEFINER function callable by clients that never checks who the caller is', 'It runs with owner rights. If it is meant to be public, review it and add it to the allow file (anonExec / authExec / _why).', oth.map((x) => x.sig));
    });
  await q('Views that bypass RLS', `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m') and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select')) and not exists (select 1 from unnest(coalesce(c.reloptions,'{}')) o where o in ('security_invoker=true','security_invoker=on'))`,
    (r) => { if (r.length) add('DB-view-no-invoker', 'high', `${r.length} view(s) readable by clients without security_invoker`, 'Views run with the owner\'s rights and skip RLS of the underlying tables.', r.map((x) => x.relname)); });
  await q('anon write privileges on tables', `select c.relname, array_remove(array[case when has_table_privilege('anon',c.oid,'insert') then 'insert' end, case when has_table_privilege('anon',c.oid,'update') then 'update' end, case when has_table_privilege('anon',c.oid,'delete') then 'delete' end, case when has_table_privilege('anon',c.oid,'truncate') then 'truncate' end],null) w from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')`,
    (r) => { const t = r.filter((x) => x.w.length); if (t.length) add('DB-anon-write', 'high', `anon has write privileges on ${t.length} table(s)`, 'RLS is the only barrier left.', t.map((x) => `${x.relname}: ${x.w.join(',')}`)); });
  await q('authenticated TRUNCATE/TRIGGER privileges', `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and (has_table_privilege('authenticated',c.oid,'truncate') or has_table_privilege('authenticated',c.oid,'trigger'))`,
    (r) => { if (r.length) add('DB-auth-truncate', 'medium', 'authenticated can TRUNCATE/TRIGGER tables (RLS does not apply to TRUNCATE)', '', r.map((x) => x.relname)); });
  // column-level mass assignment: sensitive columns a client may UPDATE
  await q('Client-updatable sensitive columns', `select c.relname t, a.attname col, has_column_privilege('authenticated',c.oid,a.attnum,'update') au, has_column_privilege('anon',c.oid,a.attnum,'update') an from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and a.attname ~* $1 and (has_column_privilege('authenticated',c.oid,a.attnum,'update') or has_column_privilege('anon',c.oid,a.attnum,'update')) order by 1,2`,
    (r) => {
      const t = r.filter((x) => !ALLOW.columnWriteOk.includes(`${x.t}.${x.col}`));
      if (t.length) add('DB-column-write', 'medium', `${t.length} sensitive-looking column(s) can be UPDATEd by clients (mass assignment)`, 'RLS only decides WHICH rows; a column grant decides WHAT can change. Revoke UPDATE on the column, or list "table.column" in "columnWriteOk" with a reason.', t.map((x) => `${x.t}.${x.col}${x.an ? ' (anon!)' : ''}`));
    }, { params: [SENSITIVE_COLS] });
  // policies straight from the catalog (static regex misses dynamic/DO-block policies)
  await q('Policies that allow everything on writes', `select c.relname t, p.polname n, p.polcmd cmd, p.polpermissive perm, (0 = any(p.polroles) or exists (select 1 from pg_roles r where r.oid = any(p.polroles) and r.rolname = 'anon')) to_anon, pg_get_expr(p.polqual,p.polrelid) q, pg_get_expr(p.polwithcheck,p.polrelid) w from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace`,
    (r) => {
      const isTrue = (s) => s != null && /^\(?\s*true\s*\)?$/i.test(String(s).trim());
      const w = r.filter((x) => x.perm && x.cmd !== 'r' && (isTrue(x.q) || isTrue(x.w)));
      const hi = w.filter((x) => x.to_anon), md = w.filter((x) => !x.to_anon);
      if (hi.length) add('DB-policy-true-anon-write', 'critical', 'LIVE: write policy with true open to anon/public', 'Anyone can write those rows.', hi.map((x) => `${x.t}: ${x.n} (${x.cmd})`));
      if (md.length) add('DB-policy-true-write', 'high', 'LIVE: write policy with USING/WITH CHECK (true)', 'Every authenticated user can write every row.', md.map((x) => `${x.t}: ${x.n} (${x.cmd})`));
      const sel = r.filter((x) => x.perm && x.cmd === 'r' && isTrue(x.q));
      if (sel.length) add('DB-policy-true-select', 'info', `${sel.length} SELECT policies are USING (true)`, 'Lookup tables? Confirm none holds private data.', sel.map((x) => `${x.t}: ${x.n}`));
    });
  await q('Policies / functions that trust user_metadata', String.raw`select 'policy' k, c.relname n from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace and (coalesce(pg_get_expr(p.polqual,p.polrelid),'')||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')) ~* 'user_metadata' union all select 'function', p.oid::regprocedure::text from pg_proc p where p.pronamespace='public'::regnamespace and p.prosrc ~* '(user_metadata|raw_user_meta_data)[^,;)]{0,24}(->>?|#>>?)[[:space:]]*''?[{]?(role|is_admin|plan|admin)'`,
    (r) => { if (r.length) add('DB-user-metadata-authz', 'high', 'Policy or function reads role/plan from user_metadata (user-editable)', 'Any user can set their own user_metadata. handle_new_user must not copy role from raw_user_meta_data either.', r.map((x) => `${x.k}: ${x.n}`)); });
  await q('Storage buckets', `select id, public, file_size_limit, allowed_mime_types from storage.buckets`,
    (r) => { const w = r.filter((b) => b.public && (b.file_size_limit == null || !b.allowed_mime_types)); if (w.length) add('DB-bucket-limits', 'medium', 'Public bucket without file size limit or MIME allow-list (SEC-08)', 'Set both in Dashboard/config.toml; server-side checks alone are bypassable.', w.map((b) => `${b.id}: size=${b.file_size_limit ?? 'none'} mime=${b.allowed_mime_types ? 'set' : 'none'}`)); });
  await q('storage.objects policies open to anon', `select p.polname n, p.polcmd cmd, (0 = any(p.polroles) or exists (select 1 from pg_roles r where r.oid = any(p.polroles) and r.rolname = 'anon')) to_anon from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polpermissive`,
    (r) => {
      const wr = r.filter((x) => x.to_anon && x.cmd !== 'r'), ls = r.filter((x) => x.to_anon && (x.cmd === 'r' || x.cmd === '*'));
      if (wr.length) add('DB-storage-anon-write', 'high', 'anon can write to storage.objects', '', wr.map((x) => x.n));
      if (ls.length) add('DB-storage-anon-list', 'medium', 'anon SELECT policy on storage.objects lets anyone LIST files', 'Public buckets serve object URLs without a SELECT policy; the policy only adds listing.', ls.map((x) => x.n));
    });
  await q('pg_cron jobs with a literal Bearer secret', `select jobname, command from cron.job`,
    (r) => { const b = r.filter((j) => /bearer\s+(?!your_)[A-Za-z0-9_\-.]{16,}/i.test(j.command)); if (b.length) add('DB-cron-secret', 'high', 'cron.job stores a literal Bearer secret', 'Readable by anyone who can select from cron.job. Move it to Vault (see notifications_cron.sql) and rotate it.', b.map((j) => j.jobname || 'job')); });
  await q('pg_cron failures (7 days)', `select coalesce(j.jobname, d.jobid::text) job, count(*)::int n from cron.job_run_details d left join cron.job j on j.jobid = d.jobid where d.status = 'failed' and d.start_time > now() - interval '7 days' group by 1`,
    (r) => { if (r.length) add('DB-cron-failed', 'medium', `${r.length} pg_cron job(s) failed in the last 7 days`, 'A failing cron (e.g. push dispatch) is silent for users.', r.map((x) => `${x.job}: ${x.n} failures`)); }, { optional: true });
  await q('pg_net responses >= 400 (1 day)', `select count(*)::int n from net._http_response where (status_code >= 400 or error_msg is not null) and created > now() - interval '1 day'`,
    (r) => { if (r[0]?.n) add('DB-net-errors', 'medium', `${r[0].n} outgoing pg_net request(s) failed in the last day`, 'Usually the cron -> /api/cron/* call: wrong URL, wrong secret (401) or the app is down. net._http_response is only kept a few hours.'); }, { optional: true });
  await q('Privileged / seed accounts', `select (select count(*)::int from auth.users where email like '%@seed.example.test') seed, (select count(*)::int from public.users where role='admin') admins, (select count(*)::int from public.users where role='moderator') mods`,
    (r) => { const x = r[0]; if (x.seed) add('DB-seed-accounts', x.admins ? 'critical' : 'high', `${x.seed} seed account(s) (@seed.example.test) exist in this database`, 'Delete them (see 01_seed_cleanup_and_followup.sql).'); add('DB-staff-count', 'info', `Staff accounts: ${x.admins} admin, ${x.mods} moderator`); });
  await q('Staff accounts vs expectation', `select u.id::text id, u.role::text role, u.deleted_at is not null deleted, (au.id is null) orphan, (au.email_confirmed_at is null) unconfirmed from public.users u left join auth.users au on au.id = u.id where u.role::text <> 'user' order by 1`,
    (r) => {
      const live = r.filter((x) => !x.deleted), e = ALLOW.expectedStaff;
      const admins = live.filter((x) => x.role === 'admin'), mods = live.filter((x) => x.role === 'moderator');
      if (OPT.printHashes) console.log(JSON.stringify({ expectedStaffIds: live.map((x) => x.id) }, null, 2));
      if (e && (admins.length > e.admin || mods.length > e.moderator)) add('DB-staff-unexpected', 'high', `Staff accounts exceed the expectation: ${admins.length} admin / ${mods.length} moderator (expected at most ${e.admin} / ${e.moderator})`, "select u.id, u.username, u.role from public.users u where u.role <> 'user'");
      if (ALLOW.expectedStaffIds.length) {
        const exp = new Set(ALLOW.expectedStaffIds), got = new Set(live.map((x) => x.id));
        const extra = [...got].filter((i) => !exp.has(i)), gone = [...exp].filter((i) => !got.has(i));
        if (extra.length) add('DB-staff-unknown-id', 'high', `${extra.length} staff account(s) not in "expectedStaffIds" (swap / new admin?)`, 'A count check cannot see an admin being replaced by someone else.', extra);
        if (gone.length) add('DB-staff-missing-id', 'medium', `${gone.length} expected staff account(s) are no longer staff`, '', gone);
      }
      const sd = r.filter((x) => x.deleted); if (sd.length) add('DB-staff-soft-deleted', 'high', `${sd.length} soft-deleted account(s) still hold a staff role`, 'Set role = user when an account is deleted.', sd.map((x) => `${x.id} (${x.role})`));
      const un = r.filter((x) => x.unconfirmed || x.orphan); if (un.length) add('DB-staff-unconfirmed', 'high', `${un.length} staff account(s) with an unconfirmed email or no auth.users row`, '', un.map((x) => `${x.id} (${x.role})`));
    });
  if (ALLOW.requireAdminMfa) await q('Admins without verified MFA', `select u.id::text id from public.users u where u.role::text = 'admin' and u.deleted_at is null and not exists (select 1 from auth.mfa_factors m where m.user_id = u.id and m.status::text = 'verified')`,
    (r) => { if (r.length) add('DB-admin-no-mfa', 'medium', `${r.length} admin account(s) without a verified MFA factor`, 'Set "requireAdminMfa": false in the allow file to turn this check off.', r.map((x) => x.id)); }, { optional: true });
  await q('Entitlement overrides / non-Stripe subscriptions', `select (select count(*)::int from public.user_entitlement_overrides where coalesce(enabled, true) and (expires_at is null or expires_at > now())) ov, (select count(*)::int from public.subscriptions where status in ('active','trialing','past_due') and (provider is null or provider not in ('stripe','stripe_promptpay'))) manual`,
    (r) => {
      const x = r[0], e = ALLOW.expectedManualAccess;
      if (x.ov > e) add('DB-overrides', 'medium', `${x.ov} live entitlement override(s) (expected at most ${e})`, 'Free access that bypasses Stripe.');
      if (x.manual > e) add('DB-manual-access', 'medium', `${x.manual} live subscription(s) not from Stripe (provider null or other) (expected at most ${e})`, 'Granted by hand; expected only for test accounts.');
    });
  if (ALLOW.expectedPlansActive) await q('Plans vs expectation', `select key, is_active, price_thb from public.plans`,
    (r) => {
      const exp = new Set(ALLOW.expectedPlansActive);
      const wrong = r.filter((x) => !!x.is_active !== exp.has(x.key)).map((x) => `${x.key}: is_active=${x.is_active} (expected ${exp.has(x.key)})`);
      if (wrong.length) add('DB-plans-state', 'high', 'plans.is_active differs from "expectedPlansActive"', 'A plan was switched on/off outside the planned release (plus_toggle / activate_plus / SQL editor).', wrong);
      const free = r.filter((x) => x.is_active && x.key !== 'free' && !(Number(x.price_thb) > 0)).map((x) => `${x.key}: price_thb=${x.price_thb}`);
      if (free.length) add('DB-plan-price', 'high', 'Active paid plan with no price', '', free);
    });
  await q('Realtime publication', `select tablename from pg_publication_tables where pubname='supabase_realtime'`,
    (r) => {
      if (r.length) add('DB-realtime', 'info', `${r.length} table(s) in supabase_realtime`, 'Each emits change events; keep only what is needed.', r.map((x) => x.tablename));
      const s = r.filter((x) => /support|billing|subscription|notification|payment|entitlement|reading_profile/i.test(x.tablename) && !(ALLOW.realtimeOk ?? []).includes(x.tablename));
      if (s.length) add('DB-realtime-sensitive', 'medium', 'Sensitive-looking table(s) published to Realtime', 'Change events carry row data; RLS is the only filter.', s.map((x) => x.tablename));
    });
  await q('Manual feature switches', `select feature_key, status from public.feature_status`,
    (r) => { if (r.length) add('DB-feature-overrides', 'info', `${r.length} feature switch row(s) set by hand`, 'Rows in feature_status override the default (off / coming_soon).', r.map((x) => `${x.feature_key}: ${x.status}`)); }, { optional: true });

  // allow-listed functions must not change silently after their review
  const names = [...new Set([...ALLOW.anonExec, ...ALLOW.authExec, ...ALLOW.why])].filter((n) => /^[a-z_][a-z0-9_]*$/.test(n));
  await q('Allow-listed functions unchanged since review',
    `select p.proname as n, md5(string_agg(replace(p.prosrc, E'\\r', '') || coalesce(p.proconfig::text, '') || p.prosecdef::text || pg_get_function_arguments(p.oid), '|' order by p.oid::regprocedure::text)) as h from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1::text[]) group by 1 order by 1`,
    (r) => {
      if (OPT.printHashes) console.log(JSON.stringify({ _hash: Object.fromEntries(r.map((x) => [x.n, x.h])) }, null, 2));
      const found = new Set(r.map((x) => x.n));
      const changed = r.filter((x) => ALLOW.hash[x.n] && ALLOW.hash[x.n] !== x.h).map((x) => `${x.n}: body/ACL-relevant definition changed since review`);
      const unhashed = r.filter((x) => !ALLOW.hash[x.n]).map((x) => x.n);
      const stale = names.filter((n) => !found.has(n));
      if (changed.length) add('ALLOW-function-drift', 'high', 'Allow-listed function changed since its review', 'The "Verified <date>" note in _why is void. Re-read the body, then paste the new hash from --print-hashes.', changed);
      if (unhashed.length) add('ALLOW-function-unhashed', 'medium', 'Allow-listed function has no recorded hash', 'Read the body, then paste the output of --print-hashes into "_hash" in the allow file.', unhashed);
      if (stale.length) add('ALLOW-stale-entry', 'low', 'Allow-file entry matches no function in this database', 'Renamed or dropped? Remove it so the list stays honest.', stale);
    }, { params: [names] });

  // repo vs database migrations
  await q('Migrations: repo vs database', `select version from supabase_migrations.schema_migrations`,
    (r) => {
      const dir = path.join(ROOT, 'supabase', 'migrations');
      if (!fs.existsSync(dir)) return;
      const applied = new Set(r.map((x) => String(x.version)));
      const repo = fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).map((n) => n.split('_')[0]);
      const missing = repo.filter((v) => !applied.has(v)), extra = [...applied].filter((v) => !repo.includes(v));
      if (missing.length) add('DB-migration-missing', 'high', `${missing.length} migration(s) in the repo are not applied to this database`, 'Run supabase db push (hosted) or db reset (local).', missing);
      if (extra.length) add('DB-migration-extra', 'medium', `${extra.length} applied migration version(s) are not in the repo`, 'Applied from another branch or by hand. A hand edit that does NOT go through a migration is only caught by the function hashes above; use `supabase db diff --linked` for the rest.', extra);
    }, { optional: true });

  // data that the media rules in the migrations would reject (00_phase0_checks 0.7 / 0.10), base read from app_config
  let base = null;
  for (const s of [`select storage_public_base b from public.app_config limit 1`, `select value::text b from public.app_config where key = 'storage_public_base' limit 1`]) {
    try { const r = (await db.query(s)).rows; if (r[0]?.b) { base = String(r[0].b).replace(/^"|"$/g, ''); break; } } catch { /* try next shape */ }
  }
  if (!base) ranCheck('DB: media URLs match the storage base', 'skipped', 'app_config.storage_public_base not readable');
  else {
    let b = base.replace(/\/+$/, ''); if (!/\/storage\/v1\/object\/public$/.test(b)) b += '/storage/v1/object/public'; b += '/';
    const media = [
      ['articles.cover_path outside article-covers/<author>/', `select id::text from public.articles where cover_path is not null and not starts_with(cover_path, $1::text || 'article-covers/' || author_id::text || '/')`],
      ['article figure src outside article-covers/<author>/inline/', `select a.id::text from public.articles a, lateral (select (jsonb_path_query(a.content, '$.** ? (@.type == "figure").attrs.src') #>> '{}') as src) s where s.src is not null and not starts_with(s.src, $1::text || 'article-covers/' || a.author_id::text || '/inline/')`],
      ['users avatar/cover outside profile-images/<id>/', `select id::text from public.users where (avatar_path is not null and not starts_with(avatar_path, $1::text || 'profile-images/' || id::text || '/')) or (cover_path is not null and not starts_with(cover_path, $1::text || 'profile-images/' || id::text || '/'))`],
    ];
    for (const [label, sql] of media) await q(`Media data: ${label}`, sql, (r) => { if (r.length) add('DATA-media-prefix', 'medium', `${r.length} row(s): ${label}`, 'These rows violate the media rules; updating them will raise invalid_media. Fix the data (set null or a valid URL).', r.map((x) => x.id)); }, { params: [b], optional: true });
    await q('Media data: article hook range', `select id::text from public.articles where (hook_start_ms is null) <> (hook_end_ms is null) or hook_end_ms - hook_start_ms not between 3000 and 120000`,
      (r) => { if (r.length) add('DATA-hook-range', 'low', `${r.length} article(s) with an invalid hook range`, '', r.map((x) => x.id)); }, { optional: true });
  }

  // verify scripts (read-only PASS/FAIL table) + behavior blocks (local only)
  const verify = [
    ['supabase/snippets/99_verify_rls.sql', { A: /invalid_media/i, B: /permission denied|restore not allowed/i, C: /permission denied/i, D: /forbidden|permission denied/i }],
    ['supabase/snippets/99_verify_support.sql', {
      A: /forbidden/i, B: /forbidden|permission denied/i, C: /append.?only/i,
      // rate limit: calls 1-2 must NOT be limited, calls 3-4 must be
      D: (res) => {
        const rows = res.flatMap((x) => x.rows || []).filter((x) => x && 'g' in x).sort((a, b) => a.g - b.g);
        if (!rows.length) return /rate_limited/.test(JSON.stringify(res.map((x) => x.rows)));   // older snippet without the g/res columns
        return rows.length === 4 && !/rate_limited/.test(`${rows[0].res}${rows[1].res}`) && /rate_limited/.test(String(rows[2].res)) && /rate_limited/.test(String(rows[3].res));
      },
    }],
    ['supabase/snippets/99_verify_reading_profile.sql', { A: /permission denied/i, B: /permission denied/i, C: /permission denied/i }],
  ];
  for (const [file, expect] of verify) {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) { ranCheck(`DB: ${file}`, 'skipped', 'file not found'); continue; }
    const sql = fs.readFileSync(p, 'utf8');
    const m = sql.match(/with t\(label, ok\) as \([\s\S]*?order by ok, label;/i);
    if (m) {
      try {
        const rows = (await db.query(m[0].replace(/;\s*$/, ''))).rows; const fails = rows.filter((x) => x.result === 'FAIL');
        if (fails.length) add(`DB-verify-${path.basename(file, '.sql')}`, 'high', `${path.basename(file)}: ${fails.length} FAIL of ${rows.length}`, 'Privilege expectation violated on the live database.', fails.map((x) => x.label));
        ranCheck(`DB: ${path.basename(file)} -> ${rows.length - fails.length}/${rows.length} PASS (${where})`);
      } catch (e) { add(`DB-verify-${path.basename(file, '.sql')}-error`, 'high', `${path.basename(file)} could not run`, `${String(e.message).slice(0, 200)} (an object referenced by the script may no longer exist)`); ranCheck(`DB: ${path.basename(file)}`, 'failed', String(e.message).slice(0, 100)); }
    }
    if (!local) { ranCheck(`DB: behavior blocks in ${path.basename(file)}`, 'skipped', 'remote database: read-only mode'); continue; }
    const beh = sql.split(/^-- BEHAVIOR.*$/m)[1];
    if (!beh) continue;
    const blocks = [...beh.matchAll(/^-- ([A-Z])\) ([^\n]*)\n([\s\S]*?)(?=^-- [A-Z]\) |\s*$(?![\s\S]))/gm)];
    let pass = 0;
    for (const b of blocks) {
      let err = null, res = [];
      try { const r = await db.query(b[3]); res = Array.isArray(r) ? r : [r]; } catch (e) { err = e; }
      try { await db.query('rollback'); await db.query('reset all'); } catch { /* */ }
      const exp = expect[b[1]], isFn = typeof exp === 'function';
      if (err && !isFn && exp?.test(err.message)) pass++;
      else if (!err && (isFn ? exp(res) : exp?.test(JSON.stringify(res.map((x) => x.rows))))) pass++;   // e.g. support block D returns 'rate_limited' instead of raising
      else if (err) add(`DB-behavior-${path.basename(file, '.sql')}-${b[1]}`, 'medium', `${path.basename(file)} block ${b[1]} failed for an unexpected reason`, `${b[2].trim()} -> ${String(err.message).slice(0, 160)} (missing seed data?)`);
      else add(`DB-behavior-${path.basename(file, '.sql')}-${b[1]}`, 'medium', `${path.basename(file)} block ${b[1]} was NOT blocked`, `${b[2].trim()} -> no error / unexpected result. Either a real hole or the query matched 0 rows (local DB has no seed data: [db.seed] is disabled).`);
    }
    ranCheck(`DB: behavior blocks ${path.basename(file)} -> ${pass}/${blocks.length} blocked as expected`);
  }
  await db.end();
}

// ───────────────────────── 9) vitest suites ─────────────────────────
function runner() {
  const pm = (() => { try { return JSON.parse(fs.readFileSync(path.join(WEB, 'package.json'), 'utf8')).packageManager || ''; } catch { return ''; } })();
  if (pm.startsWith('pnpm') && run('pnpm', ['--version']).status === 0) return ['pnpm', ['exec', 'vitest']];
  return ['npx', ['--no-install', 'vitest']];
}
/** files = null -> run the whole project(s) without a file filter */
function vitest(files, projects, label, env = {}) {
  const rels = (files || []).map((f) => path.relative(WEB, f.abs).split(path.sep).join('/'));
  if (files && !rels.length) { ranCheck(label, 'skipped', 'no matching test files'); add(`TEST-${label}-none`, 'high', `${label}: the file selection matched no test files`, 'A suite that does not run is not a pass.'); return; }
  const out = path.join(os.tmpdir(), `vitest-${label.replace(/\W+/g, '_')}-${Date.now()}.json`);
  const [cmd, base] = runner();
  const r = run(cmd, [...base, 'run', ...projects.flatMap((p) => ['--project', p]), '--reporter=json', `--outputFile=${out}`, ...rels], { cwd: WEB, env });
  let j; try { j = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* */ }
  if (!j) { ranCheck(label, 'failed', ((r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')).slice(0, 220)); return; }
  const failed = [], todo = [], skip = [];
  for (const t of j.testResults || []) for (const a of t.assertionResults || []) {
    const name = a.fullName || a.title || '';
    for (const m of name.matchAll(/SEC-[A-Z]{2,5}-\d+/g)) SEEN_TAGS.add(m[0]);
    if (a.status === 'failed') failed.push(`${rel(t.name)} > ${name}`);
    else if (a.status === 'todo') todo.push(`${rel(t.name)} > ${name}`);
    else if (a.status === 'pending' || a.status === 'skipped' || a.status === 'disabled') skip.push(`${rel(t.name)} > ${name}`);
  }
  if (failed.length) add(`TEST-${label}`, 'high', `Security tests failing (${label}): ${failed.length}/${j.numTotalTests}`, 'Do not edit the test to pass; if the code is wrong, log it in docs/test-findings.md.', failed);
  else if (j.numFailedTestSuites) add(`TEST-${label}-suite`, 'high', `Test suite crashed (${label})`, 'Import/setup error - see vitest output.');
  if (!j.numTotalTests) add(`TEST-${label}-empty`, 'high', `${label}: no tests ran`, '0/0 is not a pass.');
  const floor = ALLOW.minTests?.[label];
  if (floor && j.numPassedTests < floor) add(`TEST-${label}-shrunk`, 'high', `${label}: ${j.numPassedTests} passed < baseline ${floor}`, 'Tests were deleted, skipped or excluded. Lower "minTests" in the allow file only on purpose.');
  if (todo.length) add(`TEST-${label}-todo`, 'low', `${todo.length} todo tests in ${label} = coverage not written yet`, 'Shown as "ok" in the table but nothing is checked.', todo);
  if (skip.length) add(`TEST-${label}-skipped`, 'medium', `${skip.length} skipped tests in ${label}`, '', skip);
  ranCheck(`${label}: ${j.numPassedTests}/${j.numTotalTests} passed${j.numPendingTests ? `, ${j.numPendingTests} skipped` : ''}${j.numTodoTests ? `, ${j.numTodoTests} todo` : ''}`);
}
function checkTests(all) {
  if (!OPT.tests && !OPT.dbTests) { ranCheck('Vitest security suites', 'skipped', 'use --tests / --db-tests'); return; }
  const SEC_TAG = /['"`]SEC-[A-Z]{2,5}-\d+/;          // any file with SEC-xxx-nn titles is a security suite
  const bugs = [];
  const knownBugs = (list) => { for (const f of list) for (const m of f.text.matchAll(/\b(?:it|test)\.fails\(\s*[`'"]([^`'"\n]{0,80})/g)) bugs.push(`${f.rel}: ${m[1]}`); };
  const isUnit = (f) => /\.test\.tsx?$/.test(f.rel) && !/tests\/db\//.test(f.rel);
  const isDbTest = (f) => /tests\/db\/.+\.db\.test\.ts$/.test(f.rel);
  // a committed .only silently hides every other test in the file
  const only = all.filter((f) => /\.test\.tsx?$/.test(f.rel)).flatMap((f) => [...f.text.matchAll(/\b(?:it|test|describe)\.only\s*\(/g)].map((m) => loc(f, m.index)));
  if (only.length) add('TEST-only', 'high', '.only left in a test file', 'Only that test runs; the rest of the file is silently skipped.', only);
  if (OPT.tests) {
    const re = [/src\/middleware\.test\.ts$/, /src\/lib\/auth\/.+\.test\.ts$/, /src\/lib\/supabase\/.+\.test\.ts$/, /src\/lib\/images\/upload\.test\.ts$/, /src\/lib\/entitlements\/.+\.test\.ts$/,
      /features\/auth\/lib\/.+\.test\.ts$/, /articles\/lib\/share\/share-(sign|entitlement|links|actor)\.test\.ts$/, /subscription\/lib\/(webhook|webhook\.gaps|stripe|customer|service-client|limits|upgrade)\.test\.ts$/,
      /src\/app\/(?:.+\/)?(?:api|auth)\/.+route(?:\.gaps)?\.test\.ts$/, /books\/lib\/shops\.test\.ts$/, /reports\/lib\/admin\.test\.ts$/, /support\/lib\/admin-actions\.test\.ts$/, /music\/lib\/admin\.test\.ts$/,
      /errors\/lib\/admin-actions\.test\.ts$/, /notifications\/lib\/push-endpoint\.test\.ts$/];
    const sel = all.filter((f) => isUnit(f) && (re.some((r) => r.test(f.rel)) || SEC_TAG.test(f.text)));
    knownBugs(OPT.allTests ? all.filter(isUnit) : sel);
    vitest(OPT.allTests ? null : sel, ['node', 'dom'], 'unit-security');
  }
  if (OPT.dbTests) {
    // db tests WRITE data: only ever against a local database, whatever --allow-remote says
    if (!isLocalDb(OPT.dbUrl)) ranCheck('db-security tests', 'skipped', 'non-local DB URL (db tests write data and never run against a remote database)');
    else {
      const sel = all.filter(isDbTest);   // whole db project (~30 s)
      knownBugs(sel);
      vitest(sel, ['db'], 'db-security', { SUPABASE_DB_URL: OPT.dbUrl });
    }
  }
  if (bugs.length) add('TEST-known-bugs', 'low', `${bugs.length} known-bug tests (it.fails) are counted as "passed" in the security suites`,
    'Each one describes correct behaviour the code does not have yet (docs/test-findings*.md). Fix it, or accept it with a reason.', bugs);
  const missing = ALLOW.requiredTags.filter((t) => !SEEN_TAGS.has(t));
  if (ALLOW.requiredTags.length && (OPT.tests || OPT.dbTests) && missing.length) add('TEST-tag-missing', 'high', 'Security requirement has no test that ran', 'Tag titles like "SEC-XSS-01 ..." must appear in a test that executed. Seen tags: use --print-hashes.', missing);
}

/** every function on the allow-list must be named in a tests/db file; the definers that bypass RLS need a negative case */
function checkAllowTested(files) {
  const dbTests = files.filter((f) => /(^|\/)tests\/db\//.test(f.rel) && /\.test\.tsx?$/.test(f.rel));
  if (!dbTests.length) { ranCheck('Allow-listed functions referenced by DB tests', 'skipped', 'no tests/db files'); return; }
  const names = [...new Set([...ALLOW.anonExec, ...ALLOW.authExec])];
  const miss = names.filter((n) => !dbTests.some((f) => f.text.includes(n)));
  if (miss.length) add('TEST-allowlist-untested', 'medium', `${miss.length} allow-listed function(s) are not named in any tests/db file`, '"Reviewed" is not "tested". Add at least one db test per function.', miss);
  const noNeg = ALLOW.negativeCaseFns.filter((n) => !dbTests.some((f) => f.text.includes(n) && /(draft|deleted_at|soft.?delete|needs_review|unpublished)/i.test(f.text)));
  if (noNeg.length) add('TEST-negative-case-missing', 'low', 'Definer function that bypasses RLS has no negative test (draft / soft-deleted / needs_review must not leak)', '', noNeg);
  ranCheck('Allow-listed functions referenced by DB tests');
}

// ───────────────────────── 10) bundle scan ─────────────────────────
function checkBundle() {
  if (!OPT.bundle) { ranCheck('.next/static secret scan', 'skipped', 'use --bundle / --build'); return; }
  if (OPT.build) { const b = run('npm', ['run', 'build'], { cwd: WEB, timeout: 20 * 60 * 1000 }); if (b.status !== 0) { ranCheck('build', 'failed', (b.stderr || b.stdout).slice(-200)); return; } }
  const dir = path.join(WEB, '.next', 'static');
  if (!fs.existsSync(dir)) { ranCheck('.next/static secret scan', 'skipped', 'no .next/static yet - use --build'); return; }
  const secrets = [];
  for (const n of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    const p = path.join(WEB, n); if (!fs.existsSync(p)) continue;
    for (const l of fs.readFileSync(p, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#\r\n]+)"?/); if (m && /(SECRET|SERVICE_ROLE|PRIVATE|WEBHOOK|CRON|PASSWORD)/.test(m[1]) && !/^NEXT_PUBLIC_/.test(m[1]) && m[2].trim().length >= 12) secrets.push([m[1], m[2].trim()]); }
  }
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name); if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(js|css|html|json|map|txt)$/.test(e.name)) continue;
      const t = fs.readFileSync(p, 'utf8');
      for (const [k, v] of secrets) if (t.includes(v)) hits.push(`${rel(p)} <- value of ${k}`);
      for (const sp of SECRET_PATTERNS) { sp.re.lastIndex = 0; if (sp.re.test(t)) hits.push(`${rel(p)} <- ${sp.name}`); sp.re.lastIndex = 0; }
      for (const m of t.matchAll(JWT)) { try { if (JSON.parse(Buffer.from(m[1], 'base64url').toString()).role === 'service_role') hits.push(`${rel(p)} <- service_role JWT`); } catch { /* */ } }
    }
  };
  walk(dir);
  if (hits.length) add('BUNDLE-secret', 'critical', 'Secret found inside .next/static (SEC-07)', 'Rotate the key and find the client-side import.', hits);
  ranCheck(`.next/static secret scan (checked against ${secrets.length} secret value(s) from .env*)`);
}

// ───────────────────────── 11) live URL ─────────────────────────
async function checkLive() {
  if (!OPT.url) { ranCheck('Running-server probe', 'skipped', 'use --url=http://localhost:3000'); return; }
  const base = OPT.url.replace(/\/$/, '');
  try {
    const res = await fetch(base + '/th', { redirect: 'manual' }); const h = (k) => res.headers.get(k); const lack = [];
    const enforcedCsp = !!h('content-security-policy');
    if (!enforcedCsp) lack.push(h('content-security-policy-report-only') ? 'CSP (Report-Only only)' : 'CSP');
    if (!/nosniff/i.test(h('x-content-type-options') || '')) lack.push('X-Content-Type-Options');
    if (!h('referrer-policy')) lack.push('Referrer-Policy');
    if (!h('x-frame-options') && !/frame-ancestors/i.test(h('content-security-policy') || '')) lack.push('X-Frame-Options / enforced frame-ancestors');
    if (base.startsWith('https') && !h('strict-transport-security')) lack.push('HSTS');
    if (lack.length) add('LIVE-headers', 'medium', `Response headers missing/not enforced: ${lack.join(', ')}`, `Checked ${base}/th`);
    if (h('x-powered-by')) add('LIVE-powered-by', 'low', `X-Powered-By: ${h('x-powered-by')}`);
    for (const c of res.headers.getSetCookie?.() || []) {
      if (!/httponly/i.test(c) && /sb-|auth|session/i.test(c)) add('LIVE-cookie-httponly', 'low', `Cookie ${c.split('=')[0]} has no HttpOnly`, 'Supabase SSR cookies are often readable by design; confirm.');
      if (base.startsWith('https') && !/secure/i.test(c)) add('LIVE-cookie-secure', 'medium', `Cookie ${c.split('=')[0]} has no Secure flag`);
    }
    const bad = [];
    for (const p of ['/.env', '/.env.local', '/.git/config', '/package.json', '/supabase/config.toml']) { try { const r = await fetch(base + p, { redirect: 'manual' }); if (r.status === 200) bad.push(`${p} -> 200`); } catch { /* */ } }
    if (bad.length) add('LIVE-exposed-files', 'critical', 'Internal files reachable over HTTP', '', bad);
    // cron / webhook must refuse requests without valid credentials. NOTE: if a cron route is open this really triggers it once,
    // so it only runs against localhost unless --allow-remote is given.
    const baseIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base);
    if (!baseIsLocal && !OPT.allowRemote) ranCheck('Cron / webhook without credentials', 'skipped', 'non-local --url: add --allow-remote (an open cron route would really run once)');
    else {
      const open = [];
      for (const p of PROBE.cron) for (const [method, headers] of [['GET', {}], ['POST', {}], ['GET', { Authorization: 'Bearer undefined' }], ['GET', { Authorization: 'Bearer ' }], ['POST', { Authorization: 'Bearer null' }]]) {
        try { const r = await fetch(base + p, { method: method, headers, redirect: 'manual' }); if (r.status >= 200 && r.status < 300) open.push(`${method} ${p} ${headers.Authorization ? `[${headers.Authorization}]` : '[no auth]'} -> ${r.status}`); } catch { /* */ }
      }
      for (const p of PROBE.webhook) for (const headers of [{}, { 'stripe-signature': 't=1,v1=invalid' }]) {
        try { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}', redirect: 'manual' }); if (r.status >= 200 && r.status < 300) open.push(`POST ${p} ${headers['stripe-signature'] ? '[bad signature]' : '[no signature]'} -> ${r.status}`); } catch { /* */ }
      }
      if (open.length) add('LIVE-cron-webhook-open', 'critical', 'Cron / webhook route answered 2xx without valid credentials', 'Fail-open auth (e.g. "Bearer undefined" when CRON_SECRET is unset) or missing signature check.', open);
      ranCheck(`Cron / webhook without credentials (${PROBE.cron.length} cron, ${PROBE.webhook.length} webhook)`);
    }
    ranCheck(`Running-server probe (${base})`);
  } catch (e) { ranCheck('Running-server probe', 'failed', String(e.message || e)); }
}

// ───────────────────────── report ─────────────────────────
function writeReport() {
  const supp = findings.filter((f) => ALLOW.ignoreIds.includes(f.id)).length;
  for (let i = findings.length - 1; i >= 0; i--) if (ALLOW.ignoreIds.includes(findings[i].id)) findings.splice(i, 1);
  const counts = Object.fromEntries(Object.keys(SEV).map((k) => [k, findings.filter((f) => f.sev === k).length]));
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const sorted = [...findings].sort((a, b) => SEV[b.sev] - SEV[a.sev]);
  const worst = sorted[0]?.sev;
  const failedChecks = checks.filter((c) => c.status === 'failed');
  const failedBySev = !!worst && SEV[worst] >= SEV[OPT.failOn];
  const failed = failedBySev || failedChecks.length > 0;      // a check that could not run is not a pass
  const skipped = checks.filter((c) => c.status === 'skipped').length;
  const md = ['# Logify - Security Audit Report', '', `*Generated by \`scripts/security-audit.mjs\` v3 - ${now}*`, '',
    `**Result:** ${failed ? 'FAIL' : 'PASS'} (threshold: any finding >= \`${OPT.failOn}\`; any check that failed to run also fails)${supp ? ` - ${supp} finding(s) suppressed via allow file` : ''}`, '',
    ...(failedChecks.length ? [`**${failedChecks.length} check(s) FAILED to run:** ${failedChecks.map((c) => c.name).join('; ')}`, ''] : []),
    ...(skipped ? [`*${skipped} check(s) skipped - a skipped check proves nothing.*`, ''] : []),
    '| Critical | High | Medium | Low | Info |', '| --- | --- | --- | --- | --- |', `| ${counts.critical} | ${counts.high} | ${counts.medium} | ${counts.low} | ${counts.info} |`, '',
    '## Checks', '', '| Check | Status | Note |', '| --- | --- | --- |'];
  for (const c of checks) md.push(`| ${c.name} | ${c.status === 'ran' ? 'ran' : c.status === 'skipped' ? 'skipped' : 'FAILED'} | ${c.note || ''} |`);
  md.push('');
  for (const sev of ['critical', 'high', 'medium', 'low', 'info']) {
    const list = sorted.filter((f) => f.sev === sev); if (!list.length) continue;
    md.push(`## ${sev.toUpperCase()} (${list.length})`, '');
    for (const f of list) { md.push(`### [${f.id}] ${f.title}`); if (f.detail) md.push('', f.detail); if (f.files.length) md.push('', ...f.files.map((x) => `- \`${x}\``), ...(f.more ? [`- ...and ${f.more} more`] : [])); md.push(''); }
  }
  md.push('## Limitations', '', '- Static analysis + heuristics: not a penetration test; expect some false positives and negatives.',
    '- Function ACLs are replayed from migrations; the authoritative answer is `--db` against the real database (use `--allow-remote` with a SELECT-only role for a read-only run against staging/prod).',
    '- A run against the LOCAL database proves nothing about data (staff, subscriptions, overrides, media URLs): those checks need the real database.',
    '- Not covered without Playwright: runtime XSS (SEC-01), IDOR (SEC-02/03), CSRF (SEC-05), brute-force limits (SEC-06), upload abuse (SEC-08).', '- Dependency audit needs network access.', '');
  const dir = path.join(ROOT, fs.existsSync(path.join(ROOT, 'docs')) ? 'docs' : '.');
  fs.writeFileSync(path.join(dir, 'security-report.md'), md.join('\n'));
  fs.writeFileSync(path.join(dir, 'security-report.json'), JSON.stringify({ generatedAt: now, counts, checks, findings: sorted }, null, 2));
  return { counts, dir, worst, failed, failedChecks };
}
function printSummary({ counts, dir, failed, failedChecks }) {
  const line = '-'.repeat(72);
  console.log(`\n${line}\n${C.b}Logify Security Audit v3${C.r}  root=${rel(ROOT) || '.'}\n${line}`);
  for (const c of checks) console.log(` ${c.status === 'ran' ? paint('ok', '[ok]  ') : c.status === 'skipped' ? paint('info', '[skip]') : paint('high', '[FAIL]')} ${c.name}${c.note ? paint('info', '  - ' + c.note) : ''}`);
  console.log(line);
  for (const f of [...findings].sort((a, b) => SEV[b.sev] - SEV[a.sev]).filter((x) => SEV[x.sev] >= 1)) {
    console.log(` ${paint(f.sev, ` ${f.sev.toUpperCase().padEnd(8)}`)} [${f.id}] ${f.title}`);
    for (const x of f.files.slice(0, 3)) console.log(paint('info', `            ${x}`));
    if (f.files.length > 3) console.log(paint('info', `            ... +${f.files.length - 3} more (see report)`));
  }
  console.log(`${line}\n critical ${counts.critical} | high ${counts.high} | medium ${counts.medium} | low ${counts.low} | info ${counts.info}  =>  ${failed ? paint('high', 'FAIL') : paint('ok', 'PASS')}${failedChecks.length ? paint('high', `  (${failedChecks.length} check(s) failed to run)`) : ''}`);
  console.log(` report: ${path.join(rel(dir) || '.', 'security-report.md')}\n${line}`);
}
function printHashes() {
  console.log('\n--print-hashes: paste into security-audit.allow.json after you have READ the code (a hash only proves "unchanged since you looked")');
  console.log(JSON.stringify({ actionFilesReviewed: ACTION_HASHES, seenSecTags: [...SEEN_TAGS].sort() }, null, 2));
}

// ───────────────────────── main ─────────────────────────
const { files, usedGit, tracked } = listFiles();
usedGitGlobal = usedGit;
console.log(`Scanning ${files.length} files (${usedGit ? 'git ls-files' : 'directory walk'}) at ${ROOT}`);
checkSecrets(files); checkEnvTracked({ tracked, usedGit }); checkBoundary(files); checkCode(files); checkRoutes(files);
checkSql(files); checkHeadersConfig(files); checkAudit();
await checkDb();
checkTests(files); checkAllowTested(files); checkBundle(); await checkLive();
if (OPT.printHashes) printHashes();
const rep = writeReport(); printSummary(rep);
process.exit(rep.failed ? 1 : 0);