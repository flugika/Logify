// Place at apps/web/tests/db/rls.db.test.ts  (not yet run against a real DB)  P0
// Run: SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm vitest run --project db
// Skipped when SUPABASE_DB_URL is not set. Needs a superuser connection (postgres) to create fixtures.
// Every test runs inside a transaction that is rolled back, so nothing is left in the DB.
//
// Impersonation: `set local role anon|authenticated` + request.jwt.claims (what auth.uid() reads).
// Where later migrations may legitimately turn "0 rows" into "permission denied", the assertion
// accepts both outcomes (see `blocked` / `visibleRows`).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'

const URL = process.env.SUPABASE_DB_URL
let db: Client
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>
const q = (sql: string, params: unknown[] = []) => db.query<Row>(sql, params)
const code = (e: unknown) => (e as { code?: string }).code

// Thai sample written as an escape so the source and the test output stay English-only.
const TH_PEN_NAME = '\u0e19\u0e31\u0e01\u0e40\u0e02\u0e35\u0e22\u0e19\u0e17\u0e14\u0e2a\u0e2d\u0e1a'

async function inTx(fn: () => Promise<void>) {
    await db.query('begin')
    try { await fn() } finally { await db.query('rollback') }
}

/** Run fn as a signed-in user (uid) or as anon (null); always rolls back to the savepoint afterwards. */
async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
    await db.query('savepoint as_role')
    try {
        await db.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
        if (uid) await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })])
        return await fn()
    } finally {
        await db.query('rollback to savepoint as_role')
    }
}

/** true when the statement was stopped: either 0 rows affected (RLS filter) or 42501 (privilege/RLS error). */
async function blocked(p: Promise<{ rowCount: number | null }>) {
    try { return (await p).rowCount === 0 } catch (e) { return code(e) === '42501' }
}

/** number of rows the role can see; permission denied counts as 0. `table` comes from constants in this file. */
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
         values ($1, $2, 'dbt title', $3, $4::public.content_status, $5::public.article_visibility, now(), $6)
         returning id`,
        [author, `dbt-${Math.random().toString(36).slice(2, 10)}`, o.text ?? 'hello', o.status ?? 'published',
            o.visibility ?? 'public', o.deleted ? new Date().toISOString() : null])
    return rows[0].id as string
}
const visibleIds = async (uid: string | null, ids: string[]) =>
    (await as(uid, () => q('select id from public.articles where id = any($1::uuid[])', [ids]))).rows.map((r) => r.id as string).sort()

describe.skipIf(!URL)('DB RLS / integrity (DB-RLS)', () => {
    beforeAll(async () => { db = new Client({ connectionString: URL }); await db.connect() })
    afterAll(async () => { await db?.end() })

    describe('articles: row visibility', () => {
        it('DB-RLS-01 anon sees only published + public + not-deleted articles', () => inTx(async () => {
            const a = await mkUser('a')
            const pub = await mkArticle(a)
            const draft = await mkArticle(a, { status: 'draft' })
            const gone = await mkArticle(a, { deleted: true })
            const fol = await mkArticle(a, { visibility: 'followers' })
            expect(await visibleIds(null, [pub, draft, gone, fol])).toEqual([pub])
        }))
        it('DB-RLS-02 another user cannot see a draft; the author can', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const draft = await mkArticle(a, { status: 'draft' })
            expect(await visibleIds(b, [draft])).toEqual([])
            expect(await visibleIds(a, [draft])).toEqual([draft])
        }))
        it('DB-RLS-03 followers-only article is visible to a follower but not to a stranger', () => inTx(async () => {
            const [a, f, s] = [await mkUser('a'), await mkUser('f'), await mkUser('s')]
            const art = await mkArticle(a, { visibility: 'followers' })
            await q('insert into public.follows(follower_id, following_id) values ($1, $2)', [f, a])
            expect(await visibleIds(f, [art])).toEqual([art])
            expect(await visibleIds(s, [art])).toEqual([])
        }))
    })

    describe('articles: hidden columns (sec_p3_hide_review_flags)', () => {
        it('DB-RLS-04 anon/authenticated cannot read needs_review / review_reasons / content_hash', () => inTx(async () => {
            const a = await mkUser('a')
            await mkArticle(a, { text: 'see https://example.com' })
            for (const uid of [null, a]) {
                for (const col of ['needs_review', 'review_reasons', 'content_hash'])
                    await expect(as(uid, () => q(`select ${col} from public.articles limit 1`))).rejects.toMatchObject({ code: '42501' })
                await expect(as(uid, () => q('select id, title from public.articles limit 1'))).resolves.toBeTruthy()
            }
        }))
        it('DB-RLS-05 every other articles column stays selectable (a new column must be granted explicitly)', () => inTx(async () => {
            for (const role of ['anon', 'authenticated']) {
                const { rows } = await q(
                    `select column_name as c, has_column_privilege($1, 'public.articles', column_name, 'SELECT') as ok
                       from information_schema.columns where table_schema = 'public' and table_name = 'articles'`, [role])
                expect(rows.filter((r) => !r.ok).map((r) => r.c).sort(), role).toEqual(['content_hash', 'needs_review', 'review_reasons'])
            }
        }))
        it('DB-RLS-06 the review flag trigger still sets needs_review for url / long number', () => inTx(async () => {
            const a = await mkUser('a')
            const flagged = await mkArticle(a, { text: 'visit https://example.com now' })
            const longNum = await mkArticle(a, { text: 'call 0812345678 today' })
            const clean = await mkArticle(a, { text: 'just words' })
            const { rows } = await q('select id, needs_review from public.articles where id = any($1::uuid[])', [[flagged, longNum, clean]])
            const m = Object.fromEntries(rows.map((r) => [r.id, r.needs_review]))
            expect(m[flagged]).toBe(true)
            expect(m[longNum]).toBe(true)
            expect(m[clean]).toBe(false)
        }))
    })

    describe('articles: write protection', () => {
        it('DB-RLS-07 another user cannot update or delete my article', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const art = await mkArticle(a)
            expect(await blocked(as(b, () => q(`update public.articles set title = 'hacked' where id = $1`, [art])))).toBe(true)
            expect(await blocked(as(b, () => q('delete from public.articles where id = $1', [art])))).toBe(true)
            expect((await q('select title from public.articles where id = $1', [art])).rows[0].title).toBe('dbt title')
        }))
        it('DB-RLS-08 author cannot edit counters, deleted_at, or author_id directly', () => inTx(async () => {
            const a = await mkUser('a')
            const art = await mkArticle(a)
            for (const set of ['like_count = 999', 'save_count = 999', 'share_count = 999', `deleted_at = now()`, 'needs_review = false'])
                await expect(as(a, () => q(`update public.articles set ${set} where id = $1`, [art]))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-RLS-09 cannot insert an article with someone else as author', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await expect(as(a, () => q(`insert into public.articles(author_id, slug, title) values ($1, 'dbt-x1', 't')`, [b])))
                .rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-RLS-10 author cannot hide/remove their own article (status guard)', () => inTx(async () => {
            const a = await mkUser('a')
            const art = await mkArticle(a)
            await expect(as(a, () => q(`update public.articles set status = 'hidden' where id = $1`, [art]))).rejects.toThrow(/status change not allowed/)
        }))
        it('DB-RLS-11 publishing without ownership confirmation is rejected', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(as(a, () => q(
                `insert into public.articles(author_id, slug, title, plain_text, status) values ($1, 'dbt-own1', 't', 'body', 'published')`, [a])))
                .rejects.toThrow(/ownership/i)
        }))
        it('DB-RLS-12 a cover_path outside the author folder is rejected at the DB', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(as(a, () => q(
                `insert into public.articles(author_id, slug, title, cover_path) values ($1, 'dbt-cov1', 't', 'https://evil.example/x.png')`, [a])))
                .rejects.toThrow(/invalid_media/)
        }))
    })

    describe('users: privilege escalation', () => {
        it('DB-RLS-13 user cannot change own role or counters', () => inTx(async () => {
            const a = await mkUser('a')
            for (const set of [`role = 'admin'`, 'follower_count = 999', 'following_count = 999'])
                await expect(as(a, () => q(`update public.users set ${set} where id = $1`, [a]))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-RLS-14 user can edit own profile but not someone else\'s', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            expect((await as(a, () => q(`update public.users set tagline = 'hi' where id = $1`, [a]))).rowCount).toBe(1)
            expect(await blocked(as(a, () => q(`update public.users set tagline = 'pwn' where id = $1`, [b])))).toBe(true)
        }))
        it('DB-RLS-15 links must be http(s) urls (javascript: rejected)', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(as(a, () => q(`update public.users set links = '[{"url":"javascript:alert(1)"}]'::jsonb where id = $1`, [a])))
                .rejects.toThrow(/invalid_link/)
        }))
        it('DB-RLS-16 username: once per 30 days, reserved words and old names of others are refused', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await as(a, async () => {
                await q('update public.users set username = $2 where id = $1', [a, 'dbt_new_one'])
                await expect(q('update public.users set username = $2 where id = $1', [a, 'dbt_new_two'])).rejects.toThrow(/once every 30 days/)
            })
            const c = await mkUser('c')
            await expect(as(c, () => q(`update public.users set username = 'admin' where id = $1`, [c]))).rejects.toThrow(/reserved/)
            const oldName = (await q('select username::text as u from public.users where id = $1', [b])).rows[0].u as string
            await q(`update public.users set username = 'dbt_b_renamed' where id = $1`, [b]) // as postgres: records the old name
            const d = await mkUser('d')
            await expect(as(d, () => q('update public.users set username = $2 where id = $1', [d, oldName]))).rejects.toThrow(/unavailable/)
        }))
    })

    describe('private / internal data', () => {
        it('DB-RLS-17 likes are private: only the owner sees their rows', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const art = await mkArticle(a)
            await q('insert into public.likes(user_id, article_id) values ($1, $2)', [a, art])
            expect(await visibleRows(a, 'likes', `user_id = '${a}'`)).toBe(1)
            expect(await visibleRows(b, 'likes', `user_id = '${a}'`)).toBe(0)
            expect(await visibleRows(null, 'likes', `user_id = '${a}'`)).toBe(0)
        }))
        it('DB-RLS-18 events / rate_limits / ai_cache are invisible to clients', () => inTx(async () => {
            const a = await mkUser('a')
            await q(`insert into public.events(anon_id, type) values (gen_random_uuid(), 'view')`)
            await q(`insert into public.rate_limits(key, window_start, hits) values ('dbt:' || gen_random_uuid(), now(), 1)`)
            await q(`insert into public.ai_cache(cache_key, task, result) values ('dbt-' || gen_random_uuid(), 'mood_suggest', '{}')`)
            for (const t of ['events', 'rate_limits', 'ai_cache'])
                for (const uid of [null, a]) expect(await visibleRows(uid, t), `${uid ? 'authenticated' : 'anon'} ${t}`).toBe(0)
        }))
        it('DB-RLS-19 moderation_log is readable by staff only', () => inTx(async () => {
            const [u, m] = [await mkUser('u'), await mkUser('m')]
            await setRole(m, 'moderator')
            await q(`insert into public.moderation_log(action, target_type) values ('dbt.test', 'article')`)
            expect(await visibleRows(u, 'moderation_log')).toBe(0)
            expect(await visibleRows(null, 'moderation_log')).toBe(0)
            expect(await visibleRows(m, 'moderation_log')).toBeGreaterThanOrEqual(1)
        }))
    })

    describe('admin RPC', () => {
        it('DB-RLS-20 set_user_role / moderate_article refuse non-staff', () => inTx(async () => {
            const [u, t] = [await mkUser('u'), await mkUser('t')]
            const art = await mkArticle(t)
            await expect(as(u, () => q(`select public.set_user_role($1, 'admin')`, [u]))).rejects.toMatchObject({ code: '42501' })
            await expect(as(u, () => q(`select public.moderate_article($1, 'hidden')`, [art]))).rejects.toMatchObject({ code: '42501' })
            await expect(as(null, () => q(`select public.set_user_role($1, 'admin')`, [u]))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-RLS-21 moderator cannot grant roles; admin can and it is logged', async (ctx) => {
            const ok = (await q(`select has_function_privilege('authenticated', 'public.set_user_role(uuid, public.user_role)', 'EXECUTE') as ok`)).rows[0].ok
            if (!ok) ctx.skip() // later migrations moved this behind service_role: covered by DB-PRIV tests
            await inTx(async () => {
                const [m, adm, t] = [await mkUser('m'), await mkUser('adm'), await mkUser('t')]
                await setRole(m, 'moderator'); await setRole(adm, 'admin')
                await expect(as(m, () => q(`select public.set_user_role($1, 'moderator')`, [t]))).rejects.toMatchObject({ code: '42501' })
                await as(adm, async () => {
                    await q(`select public.set_user_role($1, 'moderator')`, [t])
                    expect((await q('select role from public.users where id = $1', [t])).rows[0].role).toBe('moderator')
                    expect((await q(`select count(*)::int as n from public.moderation_log where action like 'user.role.%'`)).rows[0].n).toBeGreaterThanOrEqual(1)
                })
            })
        })
    })

    describe('signup trigger handle_new_user (sec_p1_integrity)', () => {
        const profile = async (id: string) => (await q('select username::text as u, pen_name::text as p from public.users where id = $1', [id])).rows[0]
        it('DB-RLS-22 colliding username still signs up and gets a unique, valid username', () => inTx(async () => {
            const first = await profile(await mkUser('s', { username: 'dbt_same1' }))
            const second = await profile(await mkUser('s', { username: 'dbt_same1' }))
            expect(first.u).toBe('dbt_same1')
            expect(second.u).not.toBe('dbt_same1')
            expect(second.u).toMatch(/^[a-z0-9_]{3,20}$/)
        }))
        it('DB-RLS-23 reserved username / reserved pen name cannot be taken at signup', () => inTx(async () => {
            const p = await profile(await mkUser('r', { username: 'admin', pen_name: 'Logify' }))
            expect(p.u).not.toBe('admin')
            expect(p.p.toLowerCase()).not.toBe('logify')
        }))
        it('DB-RLS-24 duplicate pen name does not break signup', () => inTx(async () => {
            const a = await profile(await mkUser('p', { pen_name: 'Dup Pen dbt' }))
            const b = await profile(await mkUser('p', { pen_name: 'Dup Pen dbt' }))
            expect(a.p).toBe('Dup Pen dbt')
            expect(b.p).not.toBe(a.p)
        }))
        it('DB-RLS-25 Thai pen name is kept', () => inTx(async () => {
            expect((await profile(await mkUser('t', { pen_name: TH_PEN_NAME }))).p).toBe(TH_PEN_NAME)
        }))
    })
})
