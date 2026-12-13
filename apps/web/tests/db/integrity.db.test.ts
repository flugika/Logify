// apps/web/tests/db/integrity.db.test.ts   P0/P1
// Covers: sec_p1_integrity (media triggers, links/avatar, signup trigger, storage select policies),
//         entitlements_enforcement (series guard, submit_music_suggestion).
// Positive media tests read the storage base URL out of the trigger source; they skip when a later migration moved it.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, code } from './_helpers'

// Thai sample written as an escape so the source and the test output stay English-only.
const TH_PATH = '\u0e44\u0e17\u0e22'

describe.skipIf(!DB_URL)('DB integrity: media / links / signup / storage (DB-INT)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle } = d

    describe('articles.cover_path / inline images (articles_validate_media)', () => {
        const setCover = (uid: string, art: string, v: string | null) =>
            as(uid, () => q('update public.articles set cover_path = $2 where id = $1', [art, v]))
        const setContent = (uid: string, art: string, src: string) =>
            as(uid, () => q('update public.articles set content = $2::jsonb where id = $1', [art, JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'figure', attrs: { src } }] }] })]))

        it('DB-INT-01 own-folder cover is accepted; null clears it', (ctx) => inTx(async () => {
            const base = await d.baseFromFn('articles_validate_media', 'article-covers'); if (!base) ctx.skip()
            const a = await mkUser('a'); const art = await mkArticle(a)
            expect((await setCover(a, art, `${base}${a}/abc_1-x.webp`)).rowCount).toBe(1)
            expect((await setCover(a, art, null)).rowCount).toBe(1)
        }))
        const badCovers: [string, (b: string, a: string, o: string) => string][] = [
            ['wrong extension', (b, a) => `${b}${a}/x.gif`],
            ['other user folder', (b, _a, o) => `${b}${o}/x.webp`],
            ['sub-folder', (b, a) => `${b}${a}/inline/x.webp`],
            ['.. traversal', (b, a, o) => `${b}${a}/../${o}/x.webp`],
            ['query string', (b, a) => `${b}${a}/x.webp?x=1`],
        ]
        for (const [name, mk] of badCovers) {
            it(`DB-INT-02 cover rejected: ${name}`, (ctx) => inTx(async () => {
                const base = await d.baseFromFn('articles_validate_media', 'article-covers'); if (!base) ctx.skip()
                const [a, o] = [await mkUser('a'), await mkUser('o')]; const art = await mkArticle(a)
                await expect(setCover(a, art, mk(base!, a, o))).rejects.toThrow(/invalid_media: cover/)
            }))
        }
        it('DB-INT-03 figure src: own /inline/ accepted (even nested); foreign folder, .. and non-image rejected', (ctx) => inTx(async () => {
            const base = await d.baseFromFn('articles_validate_media', 'article-covers'); if (!base) ctx.skip()
            const [a, o] = [await mkUser('a'), await mkUser('o')]; const art = await mkArticle(a)
            expect((await setContent(a, art, `${base}${a}/inline/p_1.png`)).rowCount).toBe(1)
            for (const bad of [`${base}${o}/inline/p.png`, `${base}${a}/inline/../x.png`, `${base}${a}/inline/p.svg`, 'https://evil.example/p.png'])
                await expect(setContent(a, art, bad), bad).rejects.toThrow(/invalid_media: image/)
        }))
    })

    describe('articles hook range (articles_validate_media)', () => {
        const setHook = (uid: string, art: string, s: number | null, e: number | null) =>
            as(uid, () => q('update public.articles set hook_start_ms = $2, hook_end_ms = $3 where id = $1', [art, s, e]))
        it.each([
            [0, 5000, true], [0, 4999, false], [0, 60000, true], [0, 60001, false],
            [1000, null, false], [null, 5000, false], [-1, 3000, false], [null, null, true],
        ])('DB-INT-05 hook %j..%j accepted=%s', async (s, e, ok) => inTx(async () => {
            const a = await mkUser('a'); const art = await mkArticle(a)
            if (ok) expect((await setHook(a, art, s as number | null, e as number | null)).rowCount).toBe(1)
            else await expect(setHook(a, art, s as number | null, e as number | null)).rejects.toThrow(/invalid_media: hook/)
        }))
        // hook-limits.ts / submit_music_suggestion say 5-60 s; the article trigger allows 3-120 s and the app never checks (F-NEW-25)
        it('DB-INT-06 a 100 s hook is rejected (spec: 5-60 s like hook-limits.ts)', async () => inTx(async () => {
            const a = await mkUser('a'); const art = await mkArticle(a)
            await expect(as(a, () => q('update public.articles set hook_start_ms = 0, hook_end_ms = 100000 where id = $1', [art]))).rejects.toThrow()
        }))
    })

    describe('users.links / avatar_path / cover_path (users_validate_links)', () => {
        const setLinks = (uid: string, v: unknown) => as(uid, () => q('update public.users set links = $2::jsonb where id = $1', [uid, JSON.stringify(v)]))
        it.each([
            ['javascript:', [{ url: 'javascript:alert(1)' }]], ['data:', [{ url: 'data:text/html,x' }]], ['ftp:', [{ url: 'ftp://a.com' }]],
            ['space', [{ url: 'http://a b.com' }]], ['501 chars', [{ url: 'https://' + 'x'.repeat(501) }]],
            ['string item', ['https://a.com']], ['null item', [null]],
        ])('DB-INT-07 links rejected: %s', async (_n, v) => inTx(async () => {
            const a = await mkUser('a')
            await expect(setLinks(a, v)).rejects.toThrow(/invalid_link/)
        }))
        it('DB-INT-08 valid links accepted: https, http, 500 chars, Thai path, item without url', () => inTx(async () => {
            const a = await mkUser('a')
            expect((await setLinks(a, [{ url: `https://example.com/${TH_PATH}` }, { url: 'http://a.co' }, { url: 'https://' + 'x'.repeat(500) }, { label: 'no url' }])).rowCount).toBe(1)
        }))
        it('DB-INT-09 links that is a JSON object (not an array) is refused', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(setLinks(a, { url: 'https://a.com' })).rejects.toThrow()
        }))
        // DB-INT-10: at most 6 links (users_links_shape + users_validate_links), each at most 1000 characters as JSON
        it('DB-INT-10 links: 6 items accepted, 7 rejected', () => inTx(async () => {
            const a = await mkUser('a'); const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://example.com/${i}` }))
            expect((await setLinks(a, mk(6))).rowCount).toBe(1)
            await expect(setLinks(a, mk(7))).rejects.toThrow(/invalid_link/)
        }))
        it('DB-INT-10b a single link object over 1000 characters is rejected (oversized label)', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(setLinks(a, [{ label: 'x'.repeat(1000), url: 'https://a.com' }])).rejects.toThrow(/invalid_link/)
        }))
        it('DB-INT-10c 10 000 items are rejected', () => inTx(async () => {
            const a = await mkUser('a')
            await expect(setLinks(a, Array.from({ length: 10_000 }, () => ({ url: 'https://a.com' })))).rejects.toThrow(/invalid_link/)
        }))

        const setImg = (uid: string, col: 'avatar_path' | 'cover_path', v: string) =>
            as(uid, () => q(`update public.users set ${col} = $2 where id = $1`, [uid, v]))
        for (const col of ['avatar_path', 'cover_path'] as const) {
            it(`DB-INT-11 ${col}: own folder accepted; foreign folder / other host rejected`, (ctx) => inTx(async () => {
                const pre = await d.baseFromFn('users_validate_links', 'profile-images'); if (!pre) ctx.skip()
                const [a, o] = [await mkUser('a'), await mkUser('o')]
                expect((await setImg(a, col, `${pre}${a}/x.jpg`)).rowCount).toBe(1)
                await expect(setImg(a, col, `${pre}${o}/x.jpg`)).rejects.toThrow(/invalid_media/)
                await expect(setImg(a, col, 'https://evil.example/x.jpg')).rejects.toThrow(/invalid_media/)
            }))
            // F-B4-05 (= F-NEW-17/19 at DB level): trigger checks only the prefix, no filename rule like the articles trigger has.
            // If DB-INT-11 is skipped (base url not parsable) this test is meaningless: it would "pass" on the harness error.
            it(`DB-INT-12 ${col}: ".." traversal inside the own folder is rejected`, () => inTx(async () => {
                const pre = await d.baseFromFn('users_validate_links', 'profile-images')
                if (!pre) throw new Error('base url not found in users_validate_links')
                const [a, o] = [await mkUser('a'), await mkUser('o')]
                await expect(setImg(a, col, `${pre}${a}/../${o}/x.jpg`)).rejects.toThrow(/invalid_media/)
            }))
        }
    })

    describe('signup trigger handle_new_user (extra cases) + soft-delete guard', () => {
        const profile = async (id: string) => (await q('select username::text as u, pen_name::text as p from public.users where id = $1', [id])).rows[0]
        it('DB-INT-13 reserved username is case-insensitive ("Admin")', () => inTx(async () => {
            expect((await profile(await mkUser('r', { username: 'Admin' }))).u).not.toBe('admin')
        }))
        it('DB-INT-14 too-short username falls back to a valid one', () => inTx(async () => {
            const p = await profile(await mkUser('s', { username: 'ab' }))
            expect(p.u).not.toBe('ab'); expect(p.u).toMatch(/^[a-z0-9_]{3,20}$/)
        }))
        it('DB-INT-15 1-char pen name falls back to the username', () => inTx(async () => {
            const p = await profile(await mkUser('s', { pen_name: 'x' }))
            expect(p.p).toBe(p.u)
        }))
        it('DB-INT-16 author cannot un-delete an article (soft delete is staff-only)', () => inTx(async () => {
            const a = await mkUser('a'); const art = await mkArticle(a, { deleted: true })
            await expect(as(a, () => q('update public.articles set deleted_at = null where id = $1', [art]))).rejects.toMatchObject({ code: '42501' })
        }))
    })

    describe('storage: no broad SELECT on public buckets (sec_p1_integrity 5)', () => {
        const count = async (uid: string | null, bucket: string) => {
            try { return (await as(uid, () => q('select count(*)::int as n from storage.objects where bucket_id = $1', [bucket]))).rows[0].n as number }
            catch (e) { if (code(e) === '42501') return 0; throw e }
        }
        for (const bucket of ['article-covers', 'book-covers', 'profile-images']) {
            it(`DB-INT-17 ${bucket}: anon sees 0 objects, each owner sees only own folder`, (ctx) => inTx(async () => {
                if (!(await q('select 1 from storage.buckets where id = $1', [bucket])).rowCount) ctx.skip()
                const [a, b] = [await mkUser('a'), await mkUser('b')]
                await q('insert into storage.objects(bucket_id, name) values ($1, $2), ($1, $3)', [bucket, `${a}/x.png`, `${b}/y.png`])
                expect(await count(null, bucket)).toBe(0)
                expect(await count(a, bucket)).toBe(1)
                expect(await count(b, bucket)).toBe(1)
            }))
        }
    })

    describe('taxonomy slug format (categories_slug_fmt / moods_slug_fmt)', () => {
        // must match SLUG_RE in features/articles/lib/actions.ts
        const bad = ['Bad_Slug', 'has space', 'x'.repeat(65), '', TH_PATH]

        // ids are not auto-generated: pick one above the current max so seed rows never collide
        const ins = (table: 'categories' | 'moods', slug: string) =>
            table === 'categories'
                ? q(`insert into public.categories (slug, name_th, name_en) values ($1, 'x', 'x')`, [slug])
                : q(`insert into public.moods (slug, name_th, name_en, valence, arousal) values ($1, 'x', 'x', 0, 0)`, [slug])

        for (const table of ['categories', 'moods'] as const) {
            it.each(bad)(`DB-INT-18 ${table}: slug %j is rejected (23514)`, (slug) => inTx(async () => {
                await expect(ins(table, slug)).rejects.toMatchObject({ code: '23514', constraint: `${table}_slug_fmt` })
            }))
        }
    })
})

describe.skipIf(!DB_URL)('DB entitlement enforcement (DB-ENT-2x)', () => {
    const d = useDb()
    const { q, as, inTx, mkUser, mkArticle } = d

    describe('articles.series_id guard (articles_entitlement_guard)', () => {
        const attach = (uid: string, art: string) => as(uid, () => q('update public.articles set series_id = gen_random_uuid() where id = $1', [art]))
        // 20261202000000_feature_status seeds article.series as coming_soon ("no UI yet"). _entitlement() then returns nothing for
        // EVERYONE (paid or not), so the Plus path below only exists once the switch is live. Each test sets the state it needs (rolled back).
        const setSwitch = (live: boolean) => live
            ? q(`delete from public.feature_status where feature_key = 'article.series'`)
            : q(`insert into public.feature_status (feature_key, status, reason) values ('article.series', 'coming_soon', 'dbt')
                 on conflict (feature_key) do update set status = 'coming_soon', until = null`)

        it('DB-ENT-20 free user: feature_required:article.series (P0001, not 42501)', () => inTx(async () => {
            await setSwitch(true)
            const a = await mkUser('a'); const art = await mkArticle(a)
            await expect(attach(a, art)).rejects.toMatchObject({ code: 'P0001', message: 'feature_required:article.series' })
        }))
        it('DB-ENT-21 Plus user passes the guard once the switch is live (then fails on the FK to series, proving the guard let it through)', (ctx) => inTx(async () => {
            if (!(await d.planId('creator_plus'))) ctx.skip()
            await setSwitch(true)
            const a = await mkUser('a'); await d.grantPlus(a); const art = await mkArticle(a)
            await expect(attach(a, art)).rejects.toMatchObject({ code: '23503' })   // red with feature_required = plan_features seed lacks article.series for creator_plus
        }))
        it('DB-ENT-21b while article.series is coming_soon even a Plus user is blocked (feature_status wins over the plan)', (ctx) => inTx(async () => {
            if (!(await d.planId('creator_plus'))) ctx.skip()
            await setSwitch(false)
            const a = await mkUser('a'); await d.grantPlus(a); const art = await mkArticle(a)
            await expect(attach(a, art)).rejects.toMatchObject({ code: 'P0001', message: 'feature_required:article.series' })
        }))
    })

    describe('submit_music_suggestion (service_role path)', () => {
        const call = (u: string | null, video: string, o: { s?: number | null; e?: number | null; moods?: number[]; emb?: boolean } = {}) =>
            q(`select public.submit_music_suggestion($1::uuid, 'u', $2, 't', 'a', null, 200, $3::boolean, $4::int, $5::int, $6::smallint[], null) as id`,
                [u, video, o.emb ?? true, o.s === undefined ? 0 : o.s, o.e === undefined ? 10000 : o.e, o.moods ?? []])
        const vid = () => Math.random().toString(36).slice(2).padEnd(11, 'x').slice(0, 11)
        const moodIds = async (n: number) => (await q('select id from public.moods where is_active order by id limit $1', [n])).rows.map((r) => r.id as number)
        // seed.sql must provide >= 3 active moods; a missing seed fails loudly instead of skipping
        const withMoods = (fn: (u: string, m: number[]) => Promise<void>) => () => inTx(async () => {
            const m = await moodIds(3); if (m.length < 3) throw new Error('seed: need >= 3 active rows in public.moods')
            await fn(await mkUser('m'), m)
        })

        it('DB-ENT-22 null user -> unauthenticated (42501)', withMoods(async (_u, m) => {
            await expect(as('service', () => call(null, vid(), { moods: m }))).rejects.toMatchObject({ code: '42501', message: 'unauthenticated' })
        }))
        for (const v of ['short', 'has space!!', 'a'.repeat(12)]) {
            it(`DB-ENT-23 video id ${JSON.stringify(v)} -> invalid_link`, withMoods(async (u, m) => {
                await expect(as('service', () => call(u, v, { moods: m }))).rejects.toThrow(/invalid_link/)
            }))
        }
        const hooks: [number, number, boolean][] = [[0, 4999, false], [0, 5000, true], [0, 60000, true], [0, 60001, false], [-1, 5000, false]]
        for (const [s0, e0, ok] of hooks) {
            it(`DB-ENT-24 hook ${s0}..${e0} accepted=${ok}`, withMoods(async (u, m) => {
                const p = as('service', () => call(u, vid(), { s: s0, e: e0, moods: m }))
                if (ok) await expect(p).resolves.toBeTruthy(); else await expect(p).rejects.toThrow(/invalid_hook/)
            }))
        }
        it('DB-ENT-25 not embeddable / 0 moods / 4 moods / unknown mood id are rejected', withMoods(async (u, m) => {
            await expect(as('service', () => call(u, vid(), { moods: m, emb: false }))).rejects.toThrow(/not_embeddable/)
            await expect(as('service', () => call(u, vid(), { moods: [] }))).rejects.toThrow(/invalid_moods/)
            await expect(as('service', () => call(u, vid(), { moods: [...m, m[0]] }))).rejects.toThrow(/invalid_moods/)
            await expect(as('service', () => call(u, vid(), { moods: [32767] }))).rejects.toThrow(/invalid_moods/)
        }))
        it('DB-ENT-26 re-submitting the same pending video returns the same id', withMoods(async (u, m) => {
            const v = vid()
            await as('service', async () => {
                const first = (await call(u, v, { moods: m })).rows[0].id
                expect((await call(u, v, { moods: m })).rows[0].id).toBe(first)
            })
        }))
        it('DB-ENT-27 6th new suggestion in an hour -> rate_limited; admin is exempt', withMoods(async (u, m) => {
            await as('service', async () => {
                for (let i = 0; i < 5; i++) await call(u, vid(), { moods: m })
                await expect(call(u, vid(), { moods: m })).rejects.toThrow(/rate_limited/)
            })
            const adm = await mkUser('adm'); await d.setRole(adm, 'admin')
            await as('service', async () => { for (let i = 0; i < 7; i++) await call(adm, vid(), { moods: m }) })
        }))
        it('DB-ENT-29 a moderator is exempt from the suggestion rate limit (role read from p_user, works via service_role)', withMoods(async (_u, m) => {
            const mod = await mkUser('mod'); await d.setRole(mod, 'moderator')
            await as('service', async () => { for (let i = 0; i < 7; i++) await call(mod, vid(), { moods: m }) })
        }))
        it('DB-ENT-30 a signed-in caller cannot submit on behalf of another user (forbidden, 42501)', withMoods(async (u, m) => {
            const other = await mkUser('o')
            // Run as postgres with JWT claims set: authenticated has no EXECUTE on this function, so this isolates the guard inside it
            await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: other, role: 'authenticated' })])
            await expect(d.attempt(() => call(u, vid(), { moods: m }))).rejects.toMatchObject({ code: '42501', message: 'forbidden' })
        }))
        // F-B4-11: `null not between` is NULL, so the validation is skipped; the failure then surfaces as a generic NOT NULL error (or inserts)
        it('DB-ENT-28 null hook bounds are rejected as invalid_hook', withMoods(async (u, m) => {
            await expect(as('service', () => call(u, vid(), { s: null, e: null, moods: m }))).rejects.toThrow(/invalid_hook/)
        }))
    })
})
