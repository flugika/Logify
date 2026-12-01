// Place at apps/web/tests/db/privileges.db.test.ts  (not yet run against a real DB)  P0
//
// How to run:
//   cd apps/web && pnpm add -D pg @types/pg
//   supabase start && supabase db reset
//   SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm vitest run --project db
// Without SUPABASE_DB_URL the whole file is skipped (regular CI stays green).
// vitest.config: add project { name: 'db', environment: 'node', include: ['tests/db/**/*.db.test.ts'], fileParallelism: false }
// Snapshots in ./__snapshots__/*.txt are created on the first run -> review before committing.
// Later runs fail if a new function becomes callable by anon/authenticated.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'

const URL = process.env.SUPABASE_DB_URL
// Exclude functions owned by extensions (e.g. pgcrypto installed into public)
const EXT = `not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`
let db: Client

type Fn = { sig: string; anon: boolean; auth: boolean; svc: boolean }

async function fns(name: string): Promise<Fn[]> {
    const { rows } = await db.query<Fn>(
        `select p.oid::regprocedure::text as sig,
                has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
                has_function_privilege('service_role', p.oid, 'EXECUTE') as svc
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = $1`, [name])
    return rows
}

/** Every overload must have exactly the stated privileges (undefined = role not checked). */
async function expectExec(name: string, want: { anon?: boolean; auth?: boolean; svc?: boolean }) {
    const rows = await fns(name)
    expect(rows.length, `function public.${name} not found`).toBeGreaterThan(0)
    for (const r of rows) {
        if (want.anon !== undefined) expect(r.anon, `${r.sig} anon`).toBe(want.anon)
        if (want.auth !== undefined) expect(r.auth, `${r.sig} authenticated`).toBe(want.auth)
        if (want.svc !== undefined) expect(r.svc, `${r.sig} service_role`).toBe(want.svc)
    }
}

const tbl = async (role: string, rel: string, priv: string) =>
    (await db.query<{ ok: boolean }>('select has_table_privilege($1, $2, $3) as ok', [role, `public.${rel}`, priv])).rows[0].ok
const exists = async (rel: string) =>
    (await db.query<{ ok: boolean }>('select to_regclass($1) is not null as ok', [`public.${rel}`])).rows[0].ok

/** Run SQL as the given role and always roll back (role comes only from constants in this file). */
async function asRole(role: 'anon' | 'authenticated', sql: string) {
    await db.query('begin')
    try {
        await db.query(`set local role ${role}`)
        return await db.query(sql)
    } finally {
        await db.query('rollback')
    }
}

describe.skipIf(!URL)('DB privileges: sec_p1 + sec_p2 (DB-PRIV)', () => {
    beforeAll(async () => { db = new Client({ connectionString: URL }); await db.connect() })
    afterAll(async () => { await db?.end() })

    describe('internal functions / triggers are not exposed as RPC (sec_p1 item 3)', () => {
        it.each([
            'article_books_limit', 'music_suggestion_auto_review', 'trg_article_mood_guard',
            'books_validate', 'articles_set_lang', 'detect_article_lang',
        ])('DB-PRIV-01 %s: not executable by anon/authenticated', (n) => expectExec(n, { anon: false, auth: false }))
    })

    describe('helpers / admin / signed-in users only', () => {
        it.each(['detect_article_lang_mix', 'norm_title', '_reading_min_mass', 'is_admin', 'save_share_preset', 'delete_share_preset', 'share_stats'])(
            'DB-PRIV-02 %s: not executable by anon, executable by authenticated', (n) => expectExec(n, { anon: false, auth: true }))
        it('DB-PRIV-03 is_moderator: executable by anon and authenticated (used by RLS policies when anon reads)', () =>
            expectExec('is_moderator', { anon: true, auth: true }))
    })

    describe('service_role only (sec_p1 item 4, sec_p2)', () => {
        it.each(['submit_music_suggestion', 'similar_tracks', 'share_rate_hit'])(
            'DB-PRIV-04 %s: service_role only', (n) => expectExec(n, { anon: false, auth: false, svc: true }))
        it.each(['record_view', 'record_share', 'create_share_link'])(
            'DB-PRIV-05 %s: not directly callable by clients', (n) => expectExec(n, { anon: false, auth: false }))
        it('DB-PRIV-06 record_view_svc (called by the article-view route): service_role can call, clients cannot; failure means view counting silently breaks', () =>
            expectExec('record_view_svc', { anon: false, auth: false, svc: true }))
    })

    describe('tables / columns (sec_p1 items 2, 5)', () => {
        it('DB-PRIV-07 follows: authenticated cannot write/delete directly (must use set_follow)', async () => {
            expect(await tbl('authenticated', 'follows', 'INSERT')).toBe(false)
            expect(await tbl('authenticated', 'follows', 'DELETE')).toBe(false)
            expect(await tbl('anon', 'follows', 'INSERT')).toBe(false)
        })
        it('DB-PRIV-08 articles.deleted_at: authenticated cannot update (prevents authors restoring admin-deleted articles)', async () => {
            const { rows } = await db.query<{ ok: boolean }>(
                `select has_column_privilege('authenticated','public.articles','deleted_at','UPDATE') as ok`)
            expect(rows[0].ok).toBe(false)
        })
        it('DB-PRIV-09 article_share_totals: readable by authenticated only, never writable', async () => {
            expect(await tbl('anon', 'article_share_totals', 'SELECT')).toBe(false)
            expect(await tbl('authenticated', 'article_share_totals', 'SELECT')).toBe(true)
            for (const p of ['INSERT', 'UPDATE', 'DELETE']) expect(await tbl('authenticated', 'article_share_totals', p)).toBe(false)
        })
    })

    describe('billing / internal data: clients can never write (plan 10.2)', () => {
        const MONEY = ['subscriptions', 'billing_customers', 'billing_payments', 'user_entitlement_overrides', 'plans', 'features', 'plan_features']
        const INTERNAL = ['rate_limits', 'share_rate_hits', 'ai_cache', 'staff_push_state', 'moderation_log']
        it.each([...MONEY, ...INTERNAL])('DB-PRIV-10 %s: anon/authenticated have no INSERT/UPDATE/DELETE', async (t) => {
            expect(await exists(t), `table public.${t} not found (update the list in this test if the name differs)`).toBe(true)
            for (const role of ['anon', 'authenticated']) for (const p of ['INSERT', 'UPDATE', 'DELETE'])
                expect(await tbl(role, t, p), `${role} ${p} ${t}`).toBe(false)
        })
        it('DB-PRIV-11 (P0) direct INSERT into subscriptions by authenticated/anon is rejected (42501)', async () => {
            await expect(asRole('authenticated', 'insert into public.subscriptions default values')).rejects.toMatchObject({ code: '42501' })
            await expect(asRole('anon', 'insert into public.subscriptions default values')).rejects.toMatchObject({ code: '42501' })
        })
    })

    describe('future objects are not automatically exposed to clients (sec_p1 item 1)', () => {
        it('DB-PRIV-12 new functions/tables created by postgres: anon/authenticated/PUBLIC have no privileges', async (ctx) => {
            if ((await db.query<{ u: string }>('select current_user as u')).rows[0].u !== 'postgres') ctx.skip()
            await db.query('begin')
            try {
                await db.query(`create function public.__acl_probe() returns int language sql as 'select 1'`)
                await db.query('create table public.__acl_probe_t(id int)')
                const f = await db.query(`select has_function_privilege('anon','public.__acl_probe()','EXECUTE') as anon,
                                                 has_function_privilege('authenticated','public.__acl_probe()','EXECUTE') as auth`)
                expect(f.rows[0]).toEqual({ anon: false, auth: false })
                for (const role of ['anon', 'authenticated'])
                    for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) expect(await tbl(role, '__acl_probe_t', p)).toBe(false)
            } finally {
                await db.query('rollback')
            }
        })
    })

    describe('is_admin() revoked from anon: policies that anon reads through must not break', () => {
        const READABLE = ['articles', 'users', 'books', 'series', 'music_tracks', 'music_clips', 'moods', 'categories', 'article_moods', 'article_books', 'plans', 'features', 'plan_features']
        it.each(READABLE)('DB-PRIV-13 anon select from %s does not fail with "permission denied for function"', async (t) => {
            if (!(await exists(t))) return
            await asRole('anon', `select 1 from public.${t} limit 1`).catch((e: Error) => {
                expect(e.message).not.toMatch(/permission denied for function/i)
            })
        })
    })

    describe('snapshots to review on change (a new client-callable function turns CI red)', () => {
        const execList = async (role: 'anon' | 'authenticated') =>
            (await db.query<{ sig: string }>(
                `select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.prokind in ('f','p') and has_function_privilege('${role}', p.oid, 'EXECUTE') and ${EXT}
                  order by 1`)).rows.map((r) => r.sig).join('\n') + '\n'
        it('DB-PRIV-14 functions executable by anon', async () => {
            await expect(await execList('anon')).toMatchFileSnapshot('./__snapshots__/anon-executable.txt')
        })
        it('DB-PRIV-15 functions executable by authenticated', async () => {
            await expect(await execList('authenticated')).toMatchFileSnapshot('./__snapshots__/authenticated-executable.txt')
        })
        it('DB-PRIV-16 tables writable by anon/authenticated (table level)', async () => {
            const { rows } = await db.query<{ t: string; role: string; p: string }>(
                `select c.relname as t, r.role,
                        concat_ws(',', case when has_table_privilege(r.role, c.oid, 'INSERT') then 'I' end,
                                       case when has_table_privilege(r.role, c.oid, 'UPDATE') then 'U' end,
                                       case when has_table_privilege(r.role, c.oid, 'DELETE') then 'D' end) as p
                   from pg_class c join pg_namespace n on n.oid = c.relnamespace
                   cross join (values ('anon'), ('authenticated')) as r(role)
                  where n.nspname = 'public' and c.relkind in ('r','p')
                    and (has_table_privilege(r.role, c.oid, 'INSERT') or has_table_privilege(r.role, c.oid, 'UPDATE') or has_table_privilege(r.role, c.oid, 'DELETE'))
                  order by 1, 2`)
            await expect(rows.map((r) => `${r.role}\t${r.t}\t${r.p}`).join('\n') + '\n').toMatchFileSnapshot('./__snapshots__/client-writable-tables.txt')
        })
    })

    describe('general rules (plan 10.3, 10.5): red = a real gap was found, record it as a finding', () => {
        it('DB-PRIV-17 every table in public has RLS enabled', async () => {
            const { rows } = await db.query<{ relname: string }>(
                `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity order by 1`)
            expect(rows.map((r) => r.relname)).toEqual([])
        })
        it('DB-PRIV-18 every SECURITY DEFINER function sets a fixed search_path', async () => {
            const { rows } = await db.query<{ sig: string }>(
                `select p.oid::regprocedure::text as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.prosecdef
                    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
                    and ${EXT} order by 1`)
            expect(rows.map((r) => r.sig)).toEqual([])
        })
    })
})