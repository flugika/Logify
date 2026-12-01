// apps/web/tests/db/_global-setup.ts - safety net for running `vitest --project db` directly (the normal path is `pnpm test:db`,
// whose scripts/check-db.mjs already printed a friendly message). Prints a short message and stops; no stack trace.
// 1) SUPABASE_DB_URL not set  -> warn only (the files then skip themselves).
// 2) SUPABASE_DB_URL set      -> the database MUST be reachable, local, and migrated.
import { Client } from 'pg'

const LOCAL = /^(localhost|127\.0\.0\.1|\[?::1\]?|host\.docker\.internal)$/

function stop(title: string, hint: string): never {
    console.error(`\n\x1b[31m✖ [db] ${title}\x1b[0m\n  ${hint}\n`)
    process.exit(1)
}

export default async function setup() {
    const url = process.env.SUPABASE_DB_URL
    if (!url) {
        console.warn('\n[db] SUPABASE_DB_URL is not set: every DB test will be SKIPPED. Use `pnpm test:db`.\n')
        return
    }
    const u = new URL(url)
    const host = u.hostname
    if (!LOCAL.test(host) && process.env.ALLOW_REMOTE_DB !== '1')
        stop(`Refusing to run against a non-local database (${host})`,
            'Some tests write real data. Use Supabase local only (or set ALLOW_REMOTE_DB=1 for a throwaway test database).')
    const c = new Client({ connectionString: url, connectionTimeoutMillis: 5000 })
    try {
        await c.connect()
    } catch (e) {
        stop('Cannot connect to the database (is Docker running and Supabase started?)',
            `Start Docker Desktop -> \`supabase start\` -> \`supabase db reset\` -> \`pnpm test:db\`   (${(e as Error).message})`)
    }
    try {
        const { rows } = await c.query(`select to_regclass('public.users') is not null as users, to_regprocedure('public.set_follow(uuid,boolean)') is not null as rpc`)
        if (!rows[0].users || !rows[0].rpc) stop('Connected, but the schema is empty or outdated', 'Run `supabase db reset` at the repo root and try again.')

        // Show which database and which migration the tests are really running against.
        try {
            const m = await c.query(`select max(version) as latest, count(*)::int as n from supabase_migrations.schema_migrations`)
            console.log(`\n[db] target ${host}:${u.port || '5432'}${u.pathname} | latest applied migration: ${m.rows[0].latest} (${m.rows[0].n} total)\n`)
        } catch {
            console.log(`\n[db] target ${host}:${u.port || '5432'}${u.pathname} | migration table not readable\n`)
        }
    } finally {
        await c.end().catch(() => { })
    }
}
