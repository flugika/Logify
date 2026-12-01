// apps/web/scripts/check-db.mjs - runs BEFORE vitest in `pnpm test:db` and explains in plain words what to start.
// Exit 0 = the local Supabase database is up and migrated; exit 1 = a short message, no stack trace.
import { execFile } from 'node:child_process'
import { Client } from 'pg'

const url = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const LOCAL = /^(localhost|127\.0\.0\.1|\[?::1\]?|host\.docker\.internal)$/
const ok = (cmd, args) => new Promise((res) => execFile(cmd, args, { timeout: 6000, windowsHide: true }, (e) => res(!e)))
const stop = (title, steps) => {
    console.error(`\n\x1b[31m✖ ${title}\x1b[0m\n`)
    steps.forEach((s, i) => console.error(`   ${i + 1}. ${s}`))
    console.error('')
    process.exit(1)
}

const host = new URL(url).hostname
if (!LOCAL.test(host) && process.env.ALLOW_REMOTE_DB !== '1')
    stop(`Refusing to run the tests against a non-local database (${host})`, [
        'Some tests write real data (DB-ENG-13/14): use Supabase local only',
        'If this really is a throwaway test database, set ALLOW_REMOTE_DB=1'])

const c = new Client({ connectionString: url, connectionTimeoutMillis: 4000 })
try {
    await c.connect()
} catch (e) {
    const refused = ['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(e?.code) || /timeout|ECONNREFUSED/i.test(String(e?.message))
    if (!refused) stop(`Cannot connect to the database: ${e?.message}`, ['Check SUPABASE_DB_URL and the password with `supabase status`'])
    const docker = await ok('docker', ['info'])
    if (!docker) stop('Docker is not running (or is not installed)', [
        'Open Docker Desktop and wait until its status is Running',
        'At the repo root run:  supabase start',
        'Then run:  supabase db reset',
        'Come back and run:  pnpm test:db'])
    const cli = await ok('supabase', ['--version'])
    stop(cli ? 'Docker is running, but Supabase local has not been started' : 'The supabase command was not found (Supabase CLI is not installed)', [
        ...(cli ? [] : ['Install the Supabase CLI: https://supabase.com/docs/guides/cli']),
        'At the repo root run:  supabase start',
        'Then run:  supabase db reset',
        'If the port is not 54322, read the DB URL from `supabase status` and set SUPABASE_DB_URL',
        'Come back and run:  pnpm test:db'])
}
try {
    const { rows } = await c.query(`select to_regclass('public.users') is not null as users, to_regprocedure('public.set_follow(uuid,boolean)') is not null as rpc`)
    if (!rows[0].users || !rows[0].rpc) stop('Connected, but the schema is empty or outdated', ['At the repo root run:  supabase db reset', 'Come back and run:  pnpm test:db'])
} finally {
    await c.end().catch(() => { })
}
