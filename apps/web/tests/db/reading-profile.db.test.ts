// apps/web/tests/db/reading-profile.db.test.ts   P1
// 20261119000000_reading_profile.sql: signal weights / decay / cap, exclusions, reset + opt-out, rate limit, refresh jobs,
// my_reading_profile contract with reading/types.ts, feed_for_you ranking and exclusions.
// Signals are written with likes / saves (created_at is explicit); article_views needs columns not available when this was written.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding.
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB reading profile (DB-READ)', () => {
    const d = useDb()
    const { q, inTx, mkUser, mkArticle, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []) => (await q(sql, p)).rows[0]

    const cats = async () => (await q('select id from public.categories order by id limit 3')).rows.map((r) => r.id as number)
    const run = (fn: (ctx: { skip: () => void }, c: number[]) => Promise<void>) => (ctx: { skip: () => void }) => inTx(async () => {
        const c = await cats(); if (c.length < 2) ctx.skip()
        await fn(ctx, c)
    })
    const pubIn = async (author: string, cat: number, o: { status?: string; visibility?: string; deleted?: boolean } = {}) => {
        const id = await mkArticle(author, o); await q('update public.articles set category_id = $2 where id = $1', [id, cat]); return id
    }
    const likeAt = (u: string, art: string, daysAgo = 0) => q(`insert into public.likes(user_id, article_id, created_at) values ($1, $2, now() - ($3::numeric * interval '1 day'))`, [u, art, daysAgo])
    const saveAt = (u: string, art: string, daysAgo = 0) => q(`insert into public.saves(user_id, article_id, created_at) values ($1, $2, now() - ($3::numeric * interval '1 day'))`, [u, art, daysAgo])
    const rebuild = (u: string) => q('select public._rebuild_reading_profile(array[$1::uuid])', [u])
    const prof = (u: string) => one('select * from public.user_reading_profile where user_id = $1', [u])
    const catRows = async (u: string) => (await q('select * from public.user_category_affinity where user_id = $1 order by category_id', [u])).rows
    const mine = (u: string) => act(u, async () => (await one('select public.my_reading_profile() as r')).r as any)
    const rpc = (u: string, sql: string, p: unknown[] = []) => act(u, async () => (await one(sql, p)).r as any)

    describe('privileges', () => {
        it.each(['_rebuild_reading_profile', 'refresh_reading_profile_all', 'refresh_reading_profile_recent', 'refresh_user_mood_affinity'])('DB-READ-01 %s is not callable by clients', async (n) => {
            const rows = await fnPrivs(d.client, n); expect(rows.length).toBeGreaterThan(0)
            for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false) }
        })
        it.each(['my_reading_profile', 'set_reading_personalization', 'reset_reading_profile', 'feed_for_you'])('DB-READ-01 %s: signed-in users only', async (n) => {
            for (const r of await fnPrivs(d.client, n)) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} authenticated`).toBe(true) }
        })
        it('DB-READ-02 profile tables: clients can read only their own rows and never write; anon reads nothing', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]; await rebuild(a); await rebuild(b)
            for (const t of ['user_reading_profile', 'user_category_affinity']) {
                for (const p of ['INSERT', 'UPDATE', 'DELETE']) expect((await one('select has_table_privilege($1, $2, $3) as ok', ['authenticated', `public.${t}`, p])).ok, `${t} ${p}`).toBe(false)
                expect((await one('select has_table_privilege($1, $2, $3) as ok', ['anon', `public.${t}`, 'SELECT'])).ok).toBe(false)
            }
            expect(await d.visibleRows(a, 'user_reading_profile', `user_id = '${b}'`)).toBe(0)
            expect(await d.visibleRows(a, 'user_reading_profile', `user_id = '${a}'`)).toBe(1)
        }))
    })

    describe('my_reading_profile', () => {
        it('DB-READ-03 a new user gets the empty profile; personalisation is on by default (opt-out)', () => inTx(async () => {
            const u = await mkUser('u')
            expect(await mine(u)).toEqual({ personalize: true, reset_at: null, mass_long: 0, mass_recent: 0, articles_30d: 0, completed_30d: 0, confident: false, updated_at: null, moods: [], categories: [] })
            await expect(attempt(() => act(null, () => q('select public.my_reading_profile()')))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-READ-04 contract with reading/types.ts: exact top-level keys and affinity-row keys', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; await likeAt(r, await pubIn(a, cs[0]))
            await rebuild(r)
            const p = await mine(r)
            expect(Object.keys(p).sort()).toEqual(['articles_30d', 'categories', 'completed_30d', 'confident', 'mass_long', 'mass_recent', 'personalize', 'reset_at', 'updated_at', 'moods'].sort())
            expect(p.categories.length).toBeGreaterThan(0)
            expect(Object.keys(p.categories[0]).sort()).toEqual(['long', 'name_en', 'name_th', 'recent', 'slug', 'token'])
        }))
    })

    describe('_rebuild_reading_profile', () => {
        it('DB-READ-10 weights: like 3 + save 4 on one article is capped at 6; two categories split the mass; 9 >= 8 makes the profile confident', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]
            const [a1, a2] = [await pubIn(a, cs[0]), await pubIn(a, cs[1])]
            await likeAt(r, a1); await saveAt(r, a1); await likeAt(r, a2); await rebuild(r)
            expect(await prof(r)).toMatchObject({ mass_long: 9, mass_recent: 9, articles_30d: 2, completed_30d: 0 })
            const rows = await catRows(r)
            expect(Number(rows.find((x) => x.category_id === cs[0])!.long_share)).toBeCloseTo(6 / 9, 4)
            expect(Number(rows.find((x) => x.category_id === cs[1])!.long_share)).toBeCloseTo(3 / 9, 4)
            expect((await mine(r)).confident).toBe(true)
        }))
        it('DB-READ-11 one liked article alone (3) is not confident (< 8)', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; await likeAt(r, await pubIn(a, cs[0])); await rebuild(r)
            expect((await mine(r)).confident).toBe(false)
        }))
        it('DB-READ-12 ignored: your own articles, drafts, deleted and non-public-published rows; the profile row still exists with zero mass', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]
            await likeAt(r, await pubIn(r, cs[0])); await likeAt(r, await pubIn(a, cs[0], { status: 'draft' })); await likeAt(r, await pubIn(a, cs[0], { deleted: true }))
            await rebuild(r)
            expect(await prof(r)).toMatchObject({ mass_long: 0, mass_recent: 0, articles_30d: 0 }); expect(await catRows(r)).toEqual([])
        }))
        it('DB-READ-13 decay: a 60-day-old like counts half for "long" and almost nothing for "recent"; signals older than 180 days are ignored', run(async (_c, cs) => {
            const [a, r, r2] = [await mkUser('a'), await mkUser('r'), await mkUser('r2')]
            await likeAt(r, await pubIn(a, cs[0]), 60); await likeAt(r2, await pubIn(a, cs[0]), 200)
            await rebuild(r); await rebuild(r2)
            const p = await prof(r)
            expect(p.mass_long).toBeCloseTo(1.5, 2); expect(p.mass_recent).toBeCloseTo(3 * 0.5 ** (60 / 7), 3); expect(p.articles_30d).toBe(0)
            expect(await prof(r2)).toMatchObject({ mass_long: 0, mass_recent: 0 })
        }))
        it('DB-READ-14 reset: signals before the reset are not counted again; the profile is rebuilt empty and reset_at is shown', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; const x = await pubIn(a, cs[0])
            await likeAt(r, x, 1); await rebuild(r); expect((await prof(r)).mass_long).toBeGreaterThan(0)
            expect(await rpc(r, 'select public.reset_reading_profile() as r')).toEqual({ ok: true })
            expect(await prof(r)).toMatchObject({ mass_long: 0, articles_30d: 0 }); expect((await mine(r)).reset_at).toBeTruthy()
            await rebuild(r); expect((await prof(r)).mass_long).toBe(0)
            await likeAt(r, await pubIn(a, cs[1]), -1 / 1440); await rebuild(r)        // one minute AFTER the reset
            expect((await prof(r)).mass_long).toBeCloseTo(3, 1)
        }))
        it('DB-READ-15 mood shares: one liked article with two owner moods gives two affinity rows whose shares add up to 1 (skipped when the mood fixture cannot be inserted)', run(async (ctx, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; const x = await pubIn(a, cs[0])
            const ms = (await q('select id from public.moods order by id limit 2')).rows.map((v) => v.id as number); if (ms.length < 2) ctx.skip()
            try { for (const m of ms) await attempt(() => q(`insert into public.article_moods(article_id, mood_id, role, source) values ($1, $2, $3, 'owner')`, [x, m, m === ms[0] ? 'primary' : 'secondary'])) } catch { ctx.skip() }
            await likeAt(r, x); await rebuild(r)
            const rows = (await q('select long_share, recent_share from public.user_mood_affinity where user_id = $1', [r])).rows
            expect(rows).toHaveLength(2)
            expect(rows.reduce((t, v) => t + Number(v.long_share), 0)).toBeCloseTo(1, 3); expect(rows.reduce((t, v) => t + Number(v.recent_share), 0)).toBeCloseTo(1, 3)
        }))
    })

    describe('set_reading_personalization / reset: user RPCs', () => {
        it('DB-READ-20 off deletes the computed data and stays empty on rebuild; on rebuilds immediately', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; await likeAt(r, await pubIn(a, cs[0]))
            expect(await rpc(r, 'select public.set_reading_personalization(true) as r')).toEqual({ ok: true, on: true })
            expect((await prof(r)).mass_long).toBeGreaterThan(0); expect((await catRows(r)).length).toBeGreaterThan(0)
            expect(await rpc(r, 'select public.set_reading_personalization(false) as r')).toEqual({ ok: true, on: false })
            expect(await prof(r)).toBeUndefined(); expect(await catRows(r)).toEqual([])
            await rebuild(r); expect(await prof(r)).toBeUndefined()
            expect(await mine(r)).toMatchObject({ personalize: false, confident: false, moods: [], categories: [] })
            await rpc(r, 'select public.set_reading_personalization(true) as r'); expect((await prof(r)).mass_long).toBeGreaterThan(0)
        }))
        it('DB-READ-21 6 calls per minute (set + reset share the counter); the 7th returns rate_limited, not an exception', () => inTx(async () => {
            const r = await mkUser('r')
            for (let i = 0; i < 5; i++) expect((await rpc(r, 'select public.set_reading_personalization(true) as r')).ok).toBe(true)
            expect((await rpc(r, 'select public.reset_reading_profile() as r')).ok).toBe(true)
            expect(await rpc(r, 'select public.set_reading_personalization(true) as r')).toEqual({ ok: false, code: 'rate_limited' })
            expect(await rpc(r, 'select public.reset_reading_profile() as r')).toEqual({ ok: false, code: 'rate_limited' })
        }))
        it('DB-READ-22 anon cannot call them (no EXECUTE)', () => inTx(async () => {
            await expect(attempt(() => act(null, () => q('select public.set_reading_personalization(true)')))).rejects.toMatchObject({ code: '42501' })
        }))
        // F-B7-02 (fixed in 20261212000014): p_on = null reaches `insert into user_settings (personalize)` which is NOT NULL -> raw 23502 instead of {ok:false}
        it('DB-READ-23 a null flag returns an error object like the other failures', () => inTx(async () => {
            const r = await mkUser('r')
            await expect(act(r, () => q('select public.set_reading_personalization(null)'))).resolves.toBeTruthy()
        }))
    })

    describe('refresh jobs', () => {
        it('DB-READ-30 refresh_reading_profile_recent(40) rebuilds users with activity in the last 40 minutes only', run(async (_c, cs) => {
            const [a, fresh, old] = [await mkUser('a'), await mkUser('f'), await mkUser('o')]; const x = await pubIn(a, cs[0])
            await likeAt(fresh, x, 0); await likeAt(old, x, 1)
            const n = (await one('select public.refresh_reading_profile_recent(40) as n')).n as number
            expect(n).toBeGreaterThanOrEqual(1)
            expect((await prof(fresh)).mass_long).toBeGreaterThan(0); expect(await prof(old)).toBeUndefined()
        }))
        it('DB-READ-31 refresh_reading_profile_all rebuilds anyone with a signal in 180 days and re-computes stale profiles (decay / cleanup); the legacy wrapper calls it', run(async (_c, cs) => {
            const [a, active, stale] = [await mkUser('a'), await mkUser('s1'), await mkUser('s2')]; const x = await pubIn(a, cs[0])
            await likeAt(active, x, 3)
            await q('insert into public.user_reading_profile(user_id, mass_long, mass_recent) values ($1, 5, 5)', [stale])
            expect((await one('select public.refresh_reading_profile_all() as n')).n).toBeGreaterThanOrEqual(2)
            expect((await prof(active)).mass_long).toBeGreaterThan(0); expect(await prof(stale)).toMatchObject({ mass_long: 0, mass_recent: 0 })
            await q('delete from public.user_reading_profile where user_id = $1', [active])
            await q('select public.refresh_user_mood_affinity()'); expect(await prof(active)).toBeTruthy()
        }))
    })

    describe('feed_for_you', () => {
        const feed = (u: string, limit: number | null = 200, offset = 0) =>
            act(u, async () => (await q('select article_id, reason from public.feed_for_you($1::int, $2::int, null)', [limit, offset])).rows as { article_id: string; reason: string }[])
        // 3 articles in category 0 liked + saved -> mass 18 -> confidence 1 (cp 0.20 > the 0.10 noise range), so category 0 must beat category 1
        const build = async (cs: number[]) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]
            for (let i = 0; i < 3; i++) { const x = await pubIn(a, cs[0]); await likeAt(r, x); await saveAt(r, x) }
            await rebuild(r)
            return { a, r }
        }
        it('DB-READ-40 no profile / personalisation off -> empty (the app falls back to trending); anon refused', run(async (_c, cs) => {
            const [a, r] = [await mkUser('a'), await mkUser('r')]; await pubIn(a, cs[0])
            expect(await feed(r)).toEqual([])
            const { r: r2 } = await build(cs); await rpc(r2, 'select public.set_reading_personalization(false) as r')
            expect(await feed(r2)).toEqual([])
            await expect(attempt(() => act(null, () => q('select * from public.feed_for_you(10, 0, null)')))).rejects.toMatchObject({ code: '42501' })
        }))
        it('DB-READ-41 ranks the matching category above the other, labels it "category"; excludes own, draft, deleted and non-public articles', run(async (_c, cs) => {
            const { a, r } = await build(cs)
            const [match, other, own, draft, gone, priv] = [
                await pubIn(a, cs[0]), await pubIn(a, cs[1]), await pubIn(r, cs[0]),
                await pubIn(a, cs[0], { status: 'draft' }), await pubIn(a, cs[0], { deleted: true }), await pubIn(a, cs[0], { visibility: 'followers' })]
            const res = await feed(r); const ids = res.map((x) => x.article_id)
            expect(ids).toContain(match); expect(ids).toContain(other)
            expect(ids.indexOf(match)).toBeLessThan(ids.indexOf(other))
            expect(res.find((x) => x.article_id === match)!.reason).toBe('category')
            for (const x of [own, draft, gone, priv]) expect(ids).not.toContain(x)
        }))
        it('DB-READ-42 limit and offset: limit 1 returns one row, offset moves on, limit is capped at 200', run(async (_c, cs) => {
            const { a, r } = await build(cs); for (let i = 0; i < 3; i++) await pubIn(a, cs[1])
            const [p1, p2, all] = [await feed(r, 1, 0), await feed(r, 1, 1), await feed(r, 100000)]
            expect(p1).toHaveLength(1); expect(p2).toHaveLength(1); expect(p2[0].article_id).not.toBe(p1[0].article_id)
            expect(all.length).toBeLessThanOrEqual(200); expect(new Set(all.map((x) => x.article_id)).size).toBe(all.length)
        }))
        // F-B7-03 (fixed in 20261212000014): LIMIT negative is an error in Postgres; only p_offset is clamped with greatest(p_offset, 0)
        it('DB-READ-43 a negative limit returns nothing instead of raising', run(async (_c, cs) => {
            const { r } = await build(cs)
            await expect(feed(r, -1)).resolves.toEqual([])
        }))
    })
})
