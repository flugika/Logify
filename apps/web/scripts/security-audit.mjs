#!/usr/bin/env node
/**
 * Logify - Security Audit v2 (single command)
 *
 * Place at  apps/web/scripts/security-audit.mjs
 *
 *   node apps/web/scripts/security-audit.mjs                 static checks + dependency audit
 *   node apps/web/scripts/security-audit.mjs --db            + live Postgres checks (catalog + supabase/snippets/99_verify_*.sql)
 *   node apps/web/scripts/security-audit.mjs --full          everything below (needs `supabase start` + a build)
 *
 * Needs Node >= 18. No new dependencies (uses `pg` from apps/web devDependencies for --db). Never modifies project files.
 * Writes docs/security-report.md and docs/security-report.json.
 *
 * Flags
 *   --db                 live DB checks. Default URL: $SUPABASE_DB_URL or postgresql://postgres:postgres@127.0.0.1:54322/postgres
 *                        Non-local hosts are refused unless --allow-remote (then only read-only catalog checks run).
 *   --db-url=<url>       override the DB URL
 *   --allow-remote       allow --db against a non-local host (read-only checks only, no behavior blocks)
 *   --tests              run security-relevant unit tests (vitest projects node+dom)
 *   --db-tests           run tests/db security suites (vitest project db)
 *   --bundle | --build   scan .next/static for secrets (--build runs the build first)
 *   --url=<base>         probe a running server (headers, cookies, exposed files)
 *   --skip-audit         skip dependency audit (offline)
 *   --fail-on=<sev>      critical|high|medium|low   (default: high) -> exit code 1
 *   --root=<path>        monorepo root
 *   --full               --db --tests --db-tests --bundle
 *
 * Suppressions
 *   - "authExec": functions that authenticated may call although they take a user id (they must check auth.uid()/is_admin() inside)
 *   - add the comment `security-audit-ignore` on a line to skip it
 *   - apps/web/scripts/security-audit.allow.json:
 *       { "anonExec": ["is_moderator"], "rlsOff": [], "ignoreIds": ["HDR-powered-by"] }
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// ───────────────────────── args / paths ─────────────────────────
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const FULL = has('--full');
const OPT = {
  db: FULL || has('--db'),
  allowRemote: has('--allow-remote'),
  dbUrl: val('db-url') || process.env.SUPABASE_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  tests: FULL || has('--tests'),
  dbTests: FULL || has('--db-tests'),
  bundle: FULL || has('--bundle') || has('--build'),
  build: has('--build'),
  audit: !has('--skip-audit'),
  url: val('url'),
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

let ALLOW = { anonExec: ['is_moderator'], authExec: [], rlsOff: [], ignoreIds: [] };
try {
  const a = JSON.parse(fs.readFileSync(path.join(WEB, 'scripts', 'security-audit.allow.json'), 'utf8'));
  ALLOW = { anonExec: [...ALLOW.anonExec, ...(a.anonExec || [])], authExec: a.authExec || [], rlsOff: a.rlsOff || [], ignoreIds: a.ignoreIds || [] };
} catch { /* no allow file */ }

// ───────────────────────── helpers ─────────────────────────
const findings = [];
const checks = [];
const add = (id, sev, title, detail = '', files = []) => findings.push({ id, sev, title, detail, files: files.slice(0, 20), more: Math.max(0, files.length - 20) });
const ranCheck = (name, status = 'ran', note = '') => checks.push({ name, status, note });
const drop = (id) => { for (let i = findings.length - 1; i >= 0; i--) if (findings[i].id === id) findings.splice(i, 1); };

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
const IS_TESTISH = /(\.test\.|\.spec\.|vitest\.setup\.|\/tests\/|\/e2e\/|\/docs\/|__snapshots__|\/mocks\/|\/snippets\/|seed[^/]*\.sql$)/;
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
      out.push({ rel: n, abs, text, testish: IS_TESTISH.test('/' + n) });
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

// ───────────────────────── 1) secrets / env / PII ─────────────────────────
const SECRET_PATTERNS = [
  { id: 'stripe-live', re: /\b[sr]k_live_[0-9A-Za-z]{20,}/g, sev: 'critical', name: 'Stripe LIVE secret key', skipTests: false },
  { id: 'stripe-test', re: /\bsk_test_[0-9A-Za-z]{20,}/g, sev: 'high', name: 'Stripe test secret key', skipTests: true },
  { id: 'stripe-whsec', re: /\bwhsec_[0-9A-Za-z]{20,}/g, sev: 'high', name: 'Stripe webhook secret', skipTests: true },
  { id: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g, sev: 'critical', name: 'Private key', skipTests: false },
  { id: 'aws', re: /\bAKIA[0-9A-Z]{16}\b/g, sev: 'high', name: 'AWS access key id', skipTests: true },
  { id: 'vapid', re: /(VAPID_PRIVATE_KEY|WEB_PUSH_PRIVATE)\w*\s*[:=]\s*['"][A-Za-z0-9_-]{30,}['"]/g, sev: 'high', name: 'VAPID private key', skipTests: true },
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
    for (const p of SECRET_PATTERNS) { if (p.skipTests && f.testish) continue; for (const m of f.text.matchAll(p.re)) push(p.id, p, loc(f, m.index)); }
    if (!f.testish) for (const m of f.text.matchAll(GENERIC)) {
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
  ranCheck('Secrets / PII in tracked source (regex + service_role JWT)');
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

function checkCode(files) {
  const code = files.filter((f) => isCode(f) && isSrc(f) && !f.testish);
  const guards = new RegExp(`\\b(${guardNames(files).join('|')})\\b|auth\\.uid|\\.auth\\.getUser`);
  const o = { html: [], htmlStatic: [], inner: [], innerStatic: [], ev: [], tls: [], session: [], redirect: [], actions: [] };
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
    if (isServerActionFile(f) && /actions?\.ts$/.test(f.rel) && !guards.test(f.text)) o.actions.push(f.rel);
  }
  if (o.html.length) add('XSS-dangerouslySetInnerHTML', 'medium', 'dangerouslySetInnerHTML with a non-constant value', 'If any part comes from users (article/bio/support text) it must be sanitized server-side (SEC-01).', o.html);
  if (o.htmlStatic.length) add('XSS-dangerouslySetInnerHTML-static', 'info', 'dangerouslySetInnerHTML with a constant / JSON-LD / sanitized value', 'Looks safe. Note: CSP script-src has unsafe-inline, so inline scripts are allowed anyway.', o.htmlStatic);
  if (o.inner.length) add('XSS-innerHTML', 'medium', '.innerHTML / .outerHTML assigned a dynamic value', '', o.inner);
  if (o.innerStatic.length) add('XSS-innerHTML-static', 'info', '.innerHTML assigned a constant string', '', o.innerStatic);
  if (o.ev.length) add('CODE-eval', 'high', 'eval / new Function used', '', o.ev);
  if (o.tls.length) add('TLS-disabled', 'high', 'TLS certificate verification disabled', '', o.tls);
  if (o.session.length) add('AUTH-getSession-server', 'medium', 'auth.getSession() on the server', 'getSession reads the cookie without verifying it with Supabase Auth; use getUser() for authorization decisions (plan F-NEW-12).', o.session);
  if (o.redirect.length) add('REDIRECT-unsafe-next', 'medium', 'next/redirect read from the query without safe-next', 'Open-redirect risk.', o.redirect);
  if (o.actions.length) add('AUTHZ-actions-review', 'low', 'Server-action files with no recognisable auth guard', `Guard names learned from lib/auth/*: ${guardNames(files).slice(0, 8).join(', ')}... Confirm RLS covers them and no user id is trusted from arguments (SEC-03).`, o.actions);
  ranCheck('Code patterns (XSS sinks, eval, TLS, getSession, open redirect, server actions) in src/');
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
  }
  const crons = files.filter((f) => /api\/cron\/.+\/route\.ts$/.test(f.rel) && !f.testish);
  const bad = crons.filter((f) => !(/CRON_SECRET/.test(f.text) && /authorization/i.test(f.text))).map((f) => f.rel);
  if (bad.length) add('CRON-auth', 'high', 'Cron route does not check Authorization: Bearer CRON_SECRET', 'Anyone could trigger it.', bad);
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
  ranCheck('Security headers in next.config / vercel.json / middleware');
}

// ───────────────────────── 7) dependency audit ─────────────────────────
function checkAudit() {
  if (!OPT.audit) { ranCheck('Dependency audit', 'skipped', '--skip-audit'); return; }
  const dir = [ROOT, WEB].find((d) => fs.existsSync(path.join(d, 'package-lock.json')) || fs.existsSync(path.join(d, 'pnpm-lock.yaml')));
  if (!dir) { ranCheck('Dependency audit', 'skipped', 'no lockfile'); add('DEPS-no-lock', 'medium', 'No lockfile found'); return; }
  const pnpm = fs.existsSync(path.join(dir, 'pnpm-lock.yaml'));
  const r = pnpm ? run('pnpm', ['audit', '--prod', '--json'], { cwd: dir }) : run('npm', ['audit', '--omit=dev', '--json'], { cwd: dir });
  let j; try { j = JSON.parse(r.stdout); } catch { /* */ }
  if (!j || j.error) { ranCheck('Dependency audit', 'failed', String(j?.error?.summary || r.stderr || 'could not parse output (offline?)').slice(0, 200)); return; }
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
  const gl = run('gitleaks', ['version']);
  if (gl.status === 0) {
    const tmp = path.join(os.tmpdir(), `gitleaks-${Date.now()}.json`);
    run('gitleaks', ['detect', '--source', ROOT, '--no-banner', '--report-format', 'json', '--report-path', tmp]);
    let leaks = []; try { leaks = JSON.parse(fs.readFileSync(tmp, 'utf8')); } catch { /* */ }
    if (leaks.length) add('GITLEAKS', 'high', `gitleaks: ${leaks.length} finding(s) incl. git history`, 'Values not shown.', leaks.map((l) => `${l.File}:${l.StartLine} ${l.RuleID}`));
    ranCheck('gitleaks (incl. history)');
  } else ranCheck('gitleaks', 'skipped', 'not installed (winget/scoop/brew install gitleaks); built-in regex scan used, git history NOT scanned');
}

// ───────────────────────── 8) live DB checks ─────────────────────────
async function checkDb() {
  if (!OPT.db) { ranCheck('Live DB checks', 'skipped', 'use --db'); return; }
  let Client;
  try { Client = createRequire(path.join(WEB, 'package.json'))('pg').Client; } catch { ranCheck('Live DB checks', 'failed', '`pg` not found: run `pnpm install` in apps/web'); return; }
  let host = '', sockHost = '';
  try { const u = new URL(OPT.dbUrl); host = u.hostname; sockHost = u.searchParams.get('host') || ''; }
  catch { const m = OPT.dbUrl.match(/^postgres(?:ql)?:\/\/[^@/]*@\/[^?]*\?(?:.*&)?host=([^&]+)/); if (m) sockHost = decodeURIComponent(m[1]); else { ranCheck('Live DB checks', 'failed', 'invalid DB URL'); return; } }
  const local = ['', 'localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host) && (!sockHost || sockHost.startsWith('/'));
  if (!local && !OPT.allowRemote) { ranCheck('Live DB checks', 'skipped', `refusing non-local host "${host}" (add --allow-remote for read-only checks)`); return; }
  const db = new Client({ connectionString: OPT.dbUrl, connectionTimeoutMillis: 8000 });
  try { await db.connect(); } catch (e) { ranCheck('Live DB checks', 'failed', `cannot connect to ${host}: ${String(e.message).slice(0, 120)}`); return; }
  const where = local ? 'local' : `REMOTE ${host}`;
  const q = async (name, sql, fn) => { try { fn((await db.query(sql)).rows); ranCheck(`DB: ${name} (${where})`); } catch (e) { ranCheck(`DB: ${name}`, 'failed', String(e.message).slice(0, 140)); try { await db.query('rollback'); } catch { /* */ } } };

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
  await q('Views that bypass RLS', `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m') and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select')) and not exists (select 1 from unnest(coalesce(c.reloptions,'{}')) o where o in ('security_invoker=true','security_invoker=on'))`,
    (r) => { if (r.length) add('DB-view-no-invoker', 'high', `${r.length} view(s) readable by clients without security_invoker`, 'Views run with the owner\'s rights and skip RLS of the underlying tables.', r.map((x) => x.relname)); });
  await q('anon write privileges on tables', `select c.relname, array_remove(array[case when has_table_privilege('anon',c.oid,'insert') then 'insert' end, case when has_table_privilege('anon',c.oid,'update') then 'update' end, case when has_table_privilege('anon',c.oid,'delete') then 'delete' end, case when has_table_privilege('anon',c.oid,'truncate') then 'truncate' end],null) w from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')`,
    (r) => { const t = r.filter((x) => x.w.length); if (t.length) add('DB-anon-write', 'high', `anon has write privileges on ${t.length} table(s)`, 'RLS is the only barrier left.', t.map((x) => `${x.relname}: ${x.w.join(',')}`)); });
  await q('authenticated TRUNCATE/TRIGGER privileges', `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and (has_table_privilege('authenticated',c.oid,'truncate') or has_table_privilege('authenticated',c.oid,'trigger'))`,
    (r) => { if (r.length) add('DB-auth-truncate', 'medium', 'authenticated can TRUNCATE/TRIGGER tables (RLS does not apply to TRUNCATE)', '', r.map((x) => x.relname)); });
  await q('Storage buckets', `select id, public, file_size_limit, allowed_mime_types from storage.buckets`,
    (r) => { const w = r.filter((b) => b.public && (b.file_size_limit == null || !b.allowed_mime_types)); if (w.length) add('DB-bucket-limits', 'medium', 'Public bucket without file size limit or MIME allow-list (SEC-08)', 'Set both in Dashboard/config.toml; server-side checks alone are bypassable.', w.map((b) => `${b.id}: size=${b.file_size_limit ?? 'none'} mime=${b.allowed_mime_types ? 'set' : 'none'}`)); });
  await q('pg_cron jobs with a literal Bearer secret', `select jobname, command from cron.job`,
    (r) => { const b = r.filter((j) => /bearer\s+(?!your_)[A-Za-z0-9_\-.]{16,}/i.test(j.command)); if (b.length) add('DB-cron-secret', 'high', 'cron.job stores a literal Bearer secret', 'Readable by anyone who can select from cron.job. Move it to Vault.', b.map((j) => j.jobname || 'job')); });
  await q('Privileged / seed accounts', `select (select count(*)::int from auth.users where email like '%@seed.example.test') seed, (select count(*)::int from public.users where role='admin') admins, (select count(*)::int from public.users where role='moderator') mods`,
    (r) => { const x = r[0]; if (x.seed) add('DB-seed-accounts', x.admins ? 'critical' : 'high', `${x.seed} seed account(s) (@seed.example.test) exist in this database`, 'Delete them (see 01_seed_cleanup_and_followup.sql).'); add('DB-staff-count', 'info', `Staff accounts: ${x.admins} admin, ${x.mods} moderator`); });
  await q('Manually granted Plus', `select count(*)::int n from public.subscriptions where status in ('active','trialing','past_due') and provider is null`,
    (r) => { if (r[0].n) add('DB-manual-plus', 'medium', `${r[0].n} live subscription(s) with provider NULL (granted by hand)`, 'Free access that bypasses Stripe; expected only for test accounts.'); });
  await q('Realtime publication', `select tablename from pg_publication_tables where pubname='supabase_realtime'`,
    (r) => { if (r.length) add('DB-realtime', 'info', `${r.length} table(s) in supabase_realtime`, 'Each emits change events; keep only what is needed.', r.map((x) => x.tablename)); });

  // verify scripts (read-only PASS/FAIL table) + behavior blocks (local only)
  const verify = [
    ['supabase/snippets/99_verify_rls.sql', { A: /invalid_media/i, B: /permission denied|restore not allowed/i, C: /permission denied/i, D: /forbidden|permission denied/i }],
    ['supabase/snippets/99_verify_support.sql', { A: /forbidden/i, B: /forbidden|permission denied/i, C: /append.?only/i, D: /rate_limited/i }],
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
      } catch (e) { add(`DB-verify-${path.basename(file, '.sql')}-error`, 'medium', `${path.basename(file)} could not run`, `${String(e.message).slice(0, 200)} (a function signature in the script may no longer exist)`); ranCheck(`DB: ${path.basename(file)}`, 'failed', String(e.message).slice(0, 100)); }
    }
    if (!local) { ranCheck(`DB: behavior blocks in ${path.basename(file)}`, 'skipped', 'remote database: read-only mode'); continue; }
    const beh = sql.split(/^-- BEHAVIOR.*$/m)[1];
    if (!beh) continue;
    const blocks = [...beh.matchAll(/^-- ([A-Z])\) ([^\n]*)\n([\s\S]*?)(?=^-- [A-Z]\) |\s*$(?![\s\S]))/gm)];
    let pass = 0;
    for (const b of blocks) {
      let err = null, out = '';
      try { const r = await db.query(b[3]); out = JSON.stringify((Array.isArray(r) ? r : [r]).map((x) => x.rows)); } catch (e) { err = e; }
      try { await db.query('rollback'); await db.query('reset all'); } catch { /* */ }
      const exp = expect[b[1]];
      if (err && exp?.test(err.message)) pass++;
      else if (!err && exp?.test(out)) pass++;   // e.g. support block D returns 'rate_limited' instead of raising
      else if (err) add(`DB-behavior-${path.basename(file, '.sql')}-${b[1]}`, 'medium', `${path.basename(file)} block ${b[1]} failed for an unexpected reason`, `${b[2].trim()} -> ${String(err.message).slice(0, 160)} (missing seed data?)`);
      else add(`DB-behavior-${path.basename(file, '.sql')}-${b[1]}`, 'medium', `${path.basename(file)} block ${b[1]} was NOT blocked`, `${b[2].trim()} -> no error. Either a real hole or the query matched 0 rows (local DB has no seed data: [db.seed] is disabled).`);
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
function vitest(files, projects, label, env = {}) {
  const rels = files.map((f) => path.relative(WEB, f.abs).split(path.sep).join('/'));
  if (!rels.length) { ranCheck(label, 'skipped', 'no matching test files'); return; }
  const out = path.join(os.tmpdir(), `vitest-${label.replace(/\W+/g, '_')}-${Date.now()}.json`);
  const [cmd, base] = runner();
  const r = run(cmd, [...base, 'run', ...projects.flatMap((p) => ['--project', p]), '--reporter=json', `--outputFile=${out}`, ...rels], { cwd: WEB, env });
  let j; try { j = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* */ }
  if (!j) { ranCheck(label, 'failed', ((r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')).slice(0, 220)); return; }
  const failed = [];
  for (const t of j.testResults || []) for (const a of t.assertionResults || []) if (a.status === 'failed') failed.push(`${rel(t.name)} > ${a.fullName || a.title}`);
  if (failed.length) add(`TEST-${label}`, 'high', `Security tests failing (${label}): ${failed.length}/${j.numTotalTests}`, 'Do not edit the test to pass; if the code is wrong, log it in docs/test-findings.md.', failed);
  else if (j.numFailedTestSuites) add(`TEST-${label}-suite`, 'high', `Test suite crashed (${label})`, 'Import/setup error - see vitest output.');
  ranCheck(`${label}: ${j.numPassedTests}/${j.numTotalTests} passed${j.numPendingTests ? `, ${j.numPendingTests} skipped` : ''}`);
}
function checkTests(all) {
  if (!OPT.tests && !OPT.dbTests) { ranCheck('Vitest security suites', 'skipped', 'use --tests / --db-tests'); return; }
  if (OPT.tests) {
    const re = [/src\/middleware\.test\.ts$/, /src\/lib\/auth\/.+\.test\.ts$/, /src\/lib\/supabase\/.+\.test\.ts$/, /src\/lib\/images\/upload\.test\.ts$/, /src\/lib\/entitlements\/.+\.test\.ts$/,
      /features\/auth\/lib\/.+\.test\.ts$/, /articles\/lib\/share\/share-(sign|entitlement|links|actor)\.test\.ts$/, /subscription\/lib\/(webhook|webhook\.gaps|stripe|customer|service-client|limits|upgrade)\.test\.ts$/,
      /src\/app\/(api|auth)\/.+route(\.gaps)?\.test\.ts$/, /books\/lib\/shops\.test\.ts$/, /reports\/lib\/admin\.test\.ts$/, /support\/lib\/admin-actions\.test\.ts$/, /music\/lib\/admin\.test\.ts$/];
    vitest(all.filter((f) => /\.test\.tsx?$/.test(f.rel) && !/tests\/db\//.test(f.rel) && re.some((r) => r.test(f.rel))), ['node', 'dom'], 'unit-security');
  }
  if (OPT.dbTests) {
    if (!OPT.dbUrl.includes('127.0.0.1') && !OPT.dbUrl.includes('localhost') && !OPT.allowRemote) { ranCheck('db-security tests', 'skipped', 'non-local DB URL'); return; }
    const set = /tests\/db\/(rls|privileges|privileges-extra|sec-extra|integrity|rate-limit-triggers|music-suggestion|billing|billing-gaps)\.db\.test\.ts$/;
    vitest(all.filter((f) => set.test(f.rel)), ['db'], 'db-security', { SUPABASE_DB_URL: OPT.dbUrl });
  }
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
  const worst = sorted[0]?.sev; const failed = worst && SEV[worst] >= SEV[OPT.failOn];
  const md = ['# Logify - Security Audit Report', '', `*Generated by \`scripts/security-audit.mjs\` v2 - ${now}*`, '',
    `**Result:** ${failed ? 'FAIL' : 'PASS'} (threshold: any finding >= \`${OPT.failOn}\`)${supp ? ` - ${supp} finding(s) suppressed via allow file` : ''}`, '',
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
    '- Function ACLs are replayed from migrations; the authoritative answer is `--db` against the real database (use `--allow-remote` for a read-only run against staging/prod).',
    '- Not covered without Playwright: runtime XSS (SEC-01), IDOR (SEC-02/03), CSRF (SEC-05), brute-force limits (SEC-06), upload abuse (SEC-08).', '- Dependency audit needs network access.', '');
  const dir = path.join(ROOT, fs.existsSync(path.join(ROOT, 'docs')) ? 'docs' : '.');
  fs.writeFileSync(path.join(dir, 'security-report.md'), md.join('\n'));
  fs.writeFileSync(path.join(dir, 'security-report.json'), JSON.stringify({ generatedAt: now, counts, checks, findings: sorted }, null, 2));
  return { counts, dir, worst, failed };
}
function printSummary({ counts, dir, failed }) {
  const line = '-'.repeat(72);
  console.log(`\n${line}\n${C.b}Logify Security Audit v2${C.r}  root=${rel(ROOT) || '.'}\n${line}`);
  for (const c of checks) console.log(` ${c.status === 'ran' ? paint('ok', '[ok]  ') : c.status === 'skipped' ? paint('info', '[skip]') : paint('high', '[FAIL]')} ${c.name}${c.note ? paint('info', '  - ' + c.note) : ''}`);
  console.log(line);
  for (const f of [...findings].sort((a, b) => SEV[b.sev] - SEV[a.sev]).filter((x) => SEV[x.sev] >= 1)) {
    console.log(` ${paint(f.sev, ` ${f.sev.toUpperCase().padEnd(8)}`)} [${f.id}] ${f.title}`);
    for (const x of f.files.slice(0, 3)) console.log(paint('info', `            ${x}`));
    if (f.files.length > 3) console.log(paint('info', `            ... +${f.files.length - 3} more (see report)`));
  }
  console.log(`${line}\n critical ${counts.critical} | high ${counts.high} | medium ${counts.medium} | low ${counts.low} | info ${counts.info}  =>  ${failed ? paint('high', 'FAIL') : paint('ok', 'PASS')}`);
  console.log(` report: ${path.join(rel(dir) || '.', 'security-report.md')}\n${line}`);
}

// ───────────────────────── main ─────────────────────────
const { files, usedGit, tracked } = listFiles();
console.log(`Scanning ${files.length} files (${usedGit ? 'git ls-files' : 'directory walk'}) at ${ROOT}`);
checkSecrets(files); checkEnvTracked({ tracked, usedGit }); checkBoundary(files); checkCode(files); checkRoutes(files);
checkSql(files); checkHeadersConfig(files); checkAudit();
await checkDb();
checkTests(files); checkBundle(); await checkLive();
const rep = writeReport(); printSummary(rep);
process.exit(rep.failed ? 1 : 0);