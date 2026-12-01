// apps/web/tests/db/_helpers.ts  — shared by the NEW *.db.test.ts files (rls/privileges keep their own copies; fold them in later)
// Not picked up as a test (name does not match *.db.test.ts).
import { beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'

export const DB_URL = process.env.SUPABASE_DB_URL
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>
export const code = (e: unknown) => (e as { code?: string }).code

/** Call inside describe.skipIf(!DB_URL): opens one connection for the file and returns fixture/impersonation helpers. */
export function useDb() {
    let db: Client
    beforeAll(async () => { db = new Client({ connectionString: DB_URL }); await db.connect() })
    afterAll(async () => { await db?.end() })

    const q = (sql: string, params: unknown[] = []) => db.query<Row>(sql, params)

    async function inTx(fn: () => Promise<void>) {
        await db.query('begin')
        try { await fn() } finally { await db.query('rollback') }
    }

    /** Run fn as signed-in user (uid), anon (null) or service_role ('service'); rolls back to a savepoint afterwards. */
    async function as<T>(who: string | null | 'service', fn: () => Promise<T>): Promise<T> {
        await db.query('savepoint as_role')
        try {
            await db.query(`set local role ${who === null ? 'anon' : who === 'service' ? 'service_role' : 'authenticated'}`)
            const claims = who === 'service' ? { role: 'service_role' } : who ? { sub: who, role: 'authenticated' } : null
            if (claims) await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
            return await fn()
        } finally {
            await db.query('rollback to savepoint as_role')
        }
    }

    /** Statement that is EXPECTED to fail inside inTx: a failed statement aborts the whole transaction, so isolate it in a savepoint. */
    async function attempt<T>(fn: () => Promise<T>): Promise<T> {
        await db.query('savepoint att')
        try { const r = await fn(); await db.query('release savepoint att'); return r }
        catch (e) { await db.query('rollback to savepoint att'); throw e }
    }

    async function visibleRows(uid: string | null, table: string, where = 'true') {
        try { return (await as(uid, () => q(`select count(*)::int as n from public.${table} where ${where}`))).rows[0].n as number }
        catch (e) { if (code(e) === '42501') return 0; throw e }
    }

    let seq = 0
    async function mkUser(tag: string, meta: Record<string, string> = {}): Promise<string> {
        const id = (await q('select gen_random_uuid() as id')).rows[0].id as string
        const uname = `dbt_${tag}${(Date.now() % 46656).toString(36)}${seq++}`.slice(0, 20)
        await q(
            `insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data)
             values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3)`,
            [id, `${uname}@example.test`, JSON.stringify({ username: uname, ...meta })])
        return id
    }
    const setRole = (id: string, role: 'moderator' | 'admin') => q('update public.users set role = $2 where id = $1', [id, role])

    async function mkArticle(author: string, o: { status?: string; visibility?: string; deleted?: boolean; text?: string } = {}) {
        const { rows } = await q(
            `insert into public.articles(author_id, slug, title, plain_text, status, visibility, ownership_confirmed_at, deleted_at)
             values ($1, $2, 'dbt title', $3, $4::public.content_status, $5::public.article_visibility, now(), $6) returning id`,
            [author, `dbt-${Math.random().toString(36).slice(2, 10)}`, o.text ?? 'hello', o.status ?? 'published',
                o.visibility ?? 'public', o.deleted ? new Date().toISOString() : null])
        return rows[0].id as string
    }

    const planId = async (key: string) => ((await q('select id from public.plans where key = $1', [key])).rows[0]?.id ?? null) as number | null

    /** Live Plus subscription written the way the webhook would (as postgres). */
    async function grantPlus(uid: string) {
        await q(
            `insert into public.subscriptions(user_id, plan_id, status, current_period_start, current_period_end, provider, provider_subscription_id)
         select $1::uuid, id, 'active', now() - interval '1 day', now() + interval '30 days', 'stripe', $2
           from public.plans where key = 'creator_plus'`, [uid, `sub_dbt_${uid}`])
    }

    /** Parses a hard-coded storage base URL out of a trigger function body (null when a later migration moved it elsewhere). */
    async function baseFromFn(fn: string, bucket: string): Promise<string | null> {
        const cfg = (await q(`select value from public.app_config where key = 'storage_public_base'`)).rows[0]?.value as string | undefined
        if (cfg) return `${cfg.replace(/\/?$/, '/')}${bucket}/`
        const { rows } = await q(
            `select p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [fn])
        const m = (rows[0]?.prosrc as string | undefined)?.match(new RegExp(`https?://[^'"\\s]+/storage/v1/object/public/${bucket}/`))
        return m ? m[0] : null
    }

    return { q, inTx, as, attempt, visibleRows, mkUser, setRole, mkArticle, planId, grantPlus, baseFromFn, get client() { return db } }
}

/** Extra connections for race tests (committed fixtures only). */
export async function newClient() { const c = new Client({ connectionString: DB_URL }); await c.connect(); return c }

export type Fn = { sig: string; anon: boolean; auth: boolean; svc: boolean }
export async function fnPrivs(db: Client, name: string): Promise<Fn[]> {
    const { rows } = await db.query<Fn>(
        `select p.oid::regprocedure::text as sig,
                has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
                has_function_privilege('service_role', p.oid, 'EXECUTE') as svc
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [name])
    return rows
}