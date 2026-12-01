// apps/web/tests/db/sec-extra.db.test.ts   P1  (not yet run against a real DB)
// Gaps left by privileges / integrity / engagement tests:
//   20261121000002 _as_user wrapper identity · 20261125000000 app_config (storage base) · column-specific links trigger
//   20261113000005 _rl_over helper · 20261121000004 hygiene (indexes / policies)
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings-batch5.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

// Thai sample written as an escape so the source and the test output stay English-only.
const TH_BODY = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35\u0e04\u0e23\u0e31\u0e1a'

describe.skipIf(!DB_URL)('DB security extras (DB-SEC)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle } = d
    const uid = async () => (await q('select auth.uid() as u')).rows[0].u as string | null

    describe('_as_user / *_svc wrappers (sec_p2)', () => {
        it('DB-SEC-01 _as_user(uuid) makes auth.uid() return that user; null clears it', () => inTx(async () => {
            const u = await mkUser('a')
            await q('select public._as_user($1::uuid)', [u]); expect(await uid()).toBe(u)
            await q('select public._as_user(null)'); expect(await uid()).toBeNull()
        }))
        it('DB-SEC-02 the identity is transaction-local: rolling back the savepoint restores it', () => inTx(async () => {
            const u = await mkUser('a')
            await q('savepoint s1'); await q('select public._as_user($1::uuid)', [u]); expect(await uid()).toBe(u)
            await q('rollback to savepoint s1'); expect(await uid()).toBeNull()
        }))
        // F-B5-04 (P3: PostgREST runs one RPC per transaction, but a SQL caller that chains *_svc calls inherits the previous user)
        // CONFIRMED (first run): auth.uid() stays userA -> it.fails until the *_svc wrappers restore the previous identity
        it.fails('DB-SEC-03 after record_view_svc(userA) returns, auth.uid() is not still userA for the rest of the transaction', () => inTx(async () => {
            const [a, au] = [await mkUser('a'), await mkUser('au')]; const art = await mkArticle(au)
            await as('service', async () => {
                await q('select public.record_view_svc($1::uuid, $2::uuid, $3, 5000, 50)', [a, art, `u:${a}`])
                expect(await uid()).not.toBe(a)
            })
        }))
    })

    describe('app_config / storage base URL (media_base_url)', () => {
        it('DB-SEC-04 clients cannot touch app_config; service_role can', async () => {
            for (const role of ['anon', 'authenticated'])
                for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'])
                    expect((await q('select has_table_privilege($1, $2, $3) as ok', [role, 'public.app_config', p])).rows[0].ok, `${role} ${p}`).toBe(false)
            expect((await q(`select has_table_privilege('service_role', 'public.app_config', 'SELECT') as ok`)).rows[0].ok).toBe(true)
        })
        it('DB-SEC-05 storage_public_base exists and ends with "/" (the triggers append the bucket name directly)', async () => {
            const v = (await q(`select value from public.app_config where key = 'storage_public_base'`)).rows[0]?.value as string | undefined
            expect(v, 'row storage_public_base missing').toBeTruthy()
            expect(v!.endsWith('/')).toBe(true)
        })
        // F-B5-03: nothing stops a value without the trailing slash; every legitimate cover is then rejected ("...publicarticle-covers/")
        it.fails('DB-SEC-06 a storage_public_base without a trailing slash cannot be saved', () => inTx(async () => {
            await expect(q(`update public.app_config set value = 'https://cdn.dbt.test/public' where key = 'storage_public_base'`)).rejects.toBeTruthy()
        }))
        it('DB-SEC-07 changing the base moves the accepted prefix for covers, inline images and avatars', () => inTx(async () => {
            await q(`update public.app_config set value = 'https://cdn.dbt.test/public/' where key = 'storage_public_base'`)
            const a = await mkUser('a'); const art = await mkArticle(a); const base = 'https://cdn.dbt.test/public/'
            expect((await as(a, () => q('update public.articles set cover_path = $2 where id = $1', [art, `${base}article-covers/${a}/c.webp`]))).rowCount).toBe(1)
            expect((await as(a, () => q('update public.users set avatar_path = $2 where id = $1', [a, `${base}profile-images/${a}/x.jpg`]))).rowCount).toBe(1)
            await expect(d.attempt(() => as(a, () => q('update public.articles set cover_path = $2 where id = $1', [art, `https://other.test/article-covers/${a}/c.webp`])))).rejects.toThrow(/invalid_media: cover/)
        }))
        it('DB-SEC-08 no config row = fail closed for media columns, but ordinary profile edits keep working', () => inTx(async () => {
            await q(`delete from public.app_config where key = 'storage_public_base'`)
            const a = await mkUser('a'); const art = await mkArticle(a)
            await expect(d.attempt(() => as(a, () => q('update public.articles set hook_start_ms = null where id = $1', [art])))).rejects.toThrow(/invalid_media: config/)
            await expect(d.attempt(() => as(a, () => q(`update public.users set avatar_path = 'x' where id = $1`, [a])))).rejects.toThrow(/invalid_media/)
            expect((await as(a, () => q(`update public.users set links = '[]'::jsonb, tagline = 'hi' where id = $1`, [a]))).rowCount).toBe(1)
        }))
    })

    describe('users.links is column-specific (F-NEW-35)', () => {
        // users_links_t is `before update of links, avatar_path, cover_path`: Postgres fires it only when one of those columns is in the
        // UPDATE's SET list. If another BEFORE trigger copies x_url / website_url ... into `links`, that copy is never validated.
        const has = async (c: string) => (await q(`select 1 from information_schema.columns where table_schema = 'public' and table_name = 'users' and column_name = $1`, [c])).rowCount === 1
        // Must match the columns that exist in a database built from the migrations (verified on Supabase local).
        const URL_COLS = ['x_url', 'website_url', 'facebook_url', 'instagram_url']
        for (const col of URL_COLS) {
            it(`DB-SEC-09 users.${col}: javascript: / data: values are rejected when set directly (not only via links)`, () => inTx(async () => {
                expect(await has(col), `column users.${col} no longer exists`).toBe(true)
                const a = await mkUser('a')
                for (const bad of ['javascript:alert(1)', 'data:text/html,x'])
                    await expect(d.attempt(() => as(a, () => q(`update public.users set ${col} = $2 where id = $1`, [a, bad])))).rejects.toBeTruthy()
                expect(JSON.stringify((await q('select links from public.users where id = $1', [a])).rows[0].links)).not.toMatch(/javascript:|data:/)
            }))
        }
    })

    describe('_rl_over rate-limit helper (engagement_rate_limit)', () => {
        const over = async (k: string, m: number, hr: number) => (await q('select public._rl_over($1, $2, $3) as o', [k, m, hr])).rows[0].o as boolean
        it('DB-SEC-10 per-minute cap: calls up to the limit pass, the next one is over; keys are independent', () => inTx(async () => {
            expect([await over('dbt:k1', 2, 100), await over('dbt:k1', 2, 100), await over('dbt:k1', 2, 100)]).toEqual([false, false, true])
            expect(await over('dbt:k2', 2, 100)).toBe(false)
        }))
        it('DB-SEC-11 per-hour cap counts earlier minutes of the same key', () => inTx(async () => {
            await q(`insert into public.rate_limits(key, window_start, hits) values ('dbt:h', date_trunc('minute', now()) - interval '5 minutes', 250), ('dbt:h', date_trunc('minute', now()) - interval '10 minutes', 60)`)
            expect(await over('dbt:h', 30, 300)).toBe(true)
            expect(await over('dbt:h2', 30, 300)).toBe(false)
        }))
        it('DB-SEC-12 only the 3-argument version exists (the old 2-argument overload was dropped)', async () => {
            const { rows } = await q(`select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '_rl_over'`)
            expect(rows).toHaveLength(1); expect(rows[0].a.split(',')).toHaveLength(3)
        })
        it('DB-SEC-13 rows older than 2 hours are eventually removed by the helper itself (2% chance per call)', () => inTx(async () => {
            await q(`insert into public.rate_limits(key, window_start, hits) values ('dbt:old', now() - interval '3 hours', 1)`)
            for (let i = 0; i < 800; i++) {
                await over('dbt:cleanup', 1_000_000, 1_000_000)
                if (!(await q(`select 1 from public.rate_limits where key = 'dbt:old'`)).rowCount) return
            }
            throw new Error('old rate_limits row was never cleaned up (probability < 1e-7 if the cleanup exists)')
        }))
    })

    describe('hygiene (sec_p3)', () => {
        it('DB-SEC-14 the dropped duplicate indexes are gone, but counting likes / followers / saves still has a leading-column index', async () => {
            for (const i of ['articles_lang_published_idx', 'follows_following_idx', 'likes_article_idx', 'music_clips_one_default_per_track'])
                expect((await q('select to_regclass($1) is not null as e', [`public.${i}`])).rows[0].e, i).toBe(false)
            for (const [t, c] of [['likes', 'article_id'], ['saves', 'article_id'], ['follows', 'following_id']]) {
                const { rowCount } = await q(
                    `select 1 from pg_index i join pg_class r on r.oid = i.indrelid join pg_namespace n on n.oid = r.relnamespace
                       join pg_attribute a on a.attrelid = r.oid and a.attnum = i.indkey[0]
                      where n.nspname = 'public' and r.relname = $1 and a.attname = $2 and i.indisvalid`, [t, c])
                expect(rowCount, `no index on ${t}(${c}, ...): count(*) in set_article_like / set_follow would scan the table`).toBeGreaterThan(0)
            }
        })
        it('DB-SEC-15 duplicate policies are gone (reports_read_own, ms_owner_read); the replacements exist', async () => {
            const { rows } = await q(`select policyname from pg_policies where schemaname = 'public' and policyname = any($1)`, [['reports_read_own', 'ms_owner_read', 'reports_read', 'suggestions_read']])
            expect(rows.map((r) => r.policyname).sort()).toEqual(['reports_read', 'suggestions_read'])
        })
        it('DB-SEC-16 hardened helpers have a fixed search_path', async () => {
            const { rows } = await q(
                `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = any($1)
                    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`,
                [['touch_updated_at', 'detect_article_lang', 'detect_article_lang_mix', 'articles_set_lang', 'norm_title', '_reading_min_mass']])
            expect(rows.map((r) => r.proname)).toEqual([])
        })
    })

    describe('article language trigger still works for signed-in authors (sec_p1 revoked detect_article_lang from authenticated; F-NEW-39)', () => {
        it('DB-SEC-17 an author can create and edit an article body without "permission denied for function"', () => inTx(async () => {
            const a = await mkUser('a')
            // insert + update in ONE as(): as() rolls back to its savepoint, so a row inserted in an earlier as() no longer exists
            await as(a, async () => {
                const r = await q(`insert into public.articles(author_id, slug, title, plain_text, content) values ($1, $2, 't', $3, '{"type":"doc","content":[]}'::jsonb) returning id, lang`,
                    [a, `dbt-${Math.random().toString(36).slice(2, 8)}`, TH_BODY])
                expect(r.rows[0].lang).toBeTruthy()
                expect((await q(`update public.articles set plain_text = 'hello world', title = 'new' where id = $1`, [r.rows[0].id])).rowCount).toBe(1)
            })
        }))
    })
})
