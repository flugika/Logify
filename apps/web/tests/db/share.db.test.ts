// apps/web/tests/db/share.db.test.ts   P1  (not yet run against a real DB)
// 20261116000002_share_rate_limit.sql (share_rate_hit) + 20261116000004_share_presets_gate.sql (save_share_preset gate).
// Privileges of share_rate_hit were tightened later (DB-PRIV-04/20 = service_role only), so it is called as postgres here.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, type Row } from './_helpers'
import { makeAct } from './_act'

 
describe.skipIf(!DB_URL)('DB share: rate limit + presets gate (DB-SHR)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const uuid = async () => (await one('select gen_random_uuid()::text as u')).u as string
    const hit = async (key: string | null, limit: number, win: number) => (await one('select public.share_rate_hit($1, $2, $3) as r', [key, limit, win])).r as number
    const rows = async (key: string) => (await q('select bucket, n from public.share_rate_hits where key = $1', [key])).rows

    describe('share_rate_hit (fixed window)', () => {
        it('DB-SHR-01 calls up to the limit return 0; the next returns the seconds to wait (1..window) and is not counted', () => inTx(async () => {
            const k = `shr:u:${await uuid()}`
            expect([await hit(k, 3, 60), await hit(k, 3, 60), await hit(k, 3, 60)]).toEqual([0, 0, 0])
            const wait = await hit(k, 3, 60)
            expect(wait).toBeGreaterThanOrEqual(1); expect(wait).toBeLessThanOrEqual(60)
            await hit(k, 3, 60)
            expect((await rows(k)).map((r) => r.n)).toEqual([3])
        }))
        it('DB-SHR-02 the wait time equals the time left in the window and the bucket is aligned to the window size', () => inTx(async () => {
            const k = `shr:a:${await uuid()}`
            await hit(k, 1, 60); const wait = await hit(k, 1, 60)
            const r = await one(
                `select ceil(extract(epoch from (bucket + interval '60 seconds' - now())))::int as left_s,
                        bucket = to_timestamp(floor(extract(epoch from now()) / 60) * 60) as aligned
                   from public.share_rate_hits where key = $1`, [k])
            expect(r.aligned).toBe(true); expect(wait).toBe(Math.max(1, r.left_s))
        }))
        it('DB-SHR-03 keys are independent (different id, same id with another scope or actor type)', () => inTx(async () => {
            const id = await uuid()
            expect(await hit(`shr:u:${id}`, 1, 60)).toBe(0)
            expect(await hit(`shr:u:${id}`, 1, 60)).toBeGreaterThan(0)
            expect(await hit(`shr:a:${id}`, 1, 60)).toBe(0)
            expect(await hit(`dl:u:${id}`, 1, 60)).toBe(0)
            expect(await hit(`shr:u:${await uuid()}`, 1, 60)).toBe(0)
        }))
        // The function FAILS OPEN on bad input (returns 0 = "allowed") so a caller bug disables the limiter silently; it only avoids polluting the table.
        it.each([
            ['null key', null, 5, 60], ['no scope', 'bad', 5, 60], ['bad actor type', 'shr:x:abcdef12', 5, 60], ['upper-case id', 'shr:u:ABCDEF12', 5, 60],
            ['id too short', 'shr:u:abc', 5, 60], ['limit 0', 'shr:u:abcdef12', 0, 60], ['limit 10001', 'shr:u:abcdef12', 10001, 60],
            ['window 0', 'shr:u:abcdef12', 5, 0], ['window 3601', 'shr:u:abcdef12', 5, 3601],
        ])('DB-SHR-04 invalid input (%s) returns 0 and writes nothing', async (_n, key, limit, win) => inTx(async () => {
            expect(await hit(key as string | null, limit as number, win as number)).toBe(0)
            expect((await one(`select count(*)::int as n from public.share_rate_hits where key = 'shr:u:abcdef12' or key = $1`, [key])).n).toBe(0)
        }))
        it('DB-SHR-05 boundaries: limit 1 / 10000 and window 1 / 3600 are valid (a row is written)', () => inTx(async () => {
            for (const [l, w] of [[1, 1], [10000, 3600]]) { const k = `shr:u:${await uuid()}`; await hit(k, l, w); expect(await rows(k)).toHaveLength(1) }
        }))
        it('DB-SHR-06 buckets older than 2 hours are eventually removed by the function itself (1% per call)', () => inTx(async () => {
            const old = `shr:u:${await uuid()}`
            await q(`insert into public.share_rate_hits(key, bucket, n) values ($1, now() - interval '3 hours', 1)`, [old])
            const k = `shr:u:${await uuid()}`
            for (let i = 0; i < 1500; i++) {
                await hit(k, 10000, 60)
                if (!(await rows(old)).length) return
            }
            throw new Error('old share_rate_hits bucket was never cleaned up (probability < 1e-6 if the cleanup exists)')
        }), 60_000)
    })

    describe('save_share_preset (Plus gate)', () => {
        const save = (u: string | null, name: string | null, qs: string | null) => act(u, async () => (await q('select public.save_share_preset($1::text, $2::text) as r', [name, qs])).rows[0].r as string | null)
        const presets = async (u: string) => (await q('select id, name, q from public.share_presets where user_id = $1 order by name', [u])).rows
        const plus = (fn: (u: string) => Promise<void>) => (ctx: { skip: () => void }) => inTx(async () => {
            if (!(await d.planId('creator_plus'))) ctx.skip()
            const u = await mkUser('p'); await d.grantPlus(u); await fn(u)
        })

        it('DB-SHR-10 a free user gets feature_required:share.presets; anon cannot execute (42501); nothing is stored', () => inTx(async () => {
            const u = await mkUser('f')
            await expect(attempt(() => save(u, 'mine', 'a=1'))).rejects.toThrow(/feature_required:share\.presets/)
            await expect(attempt(() => save(null, 'mine', 'a=1'))).rejects.toMatchObject({ code: '42501' })
            expect(await presets(u)).toEqual([])
        }))
        it('DB-SHR-11 a Plus user can save; name is trimmed, whitespace-collapsed and cut at 24', plus(async (u) => {
            const id = await save(u, `   ${'ab  cd '.repeat(10)}`, 'bg=ff0000&font=serif')
            expect(id).toMatch(/^[0-9a-f-]{36}$/)
            const [p] = await presets(u)
            expect(p.id).toBe(id); expect(p.q).toBe('bg=ff0000&font=serif'); expect(p.name.length).toBeLessThanOrEqual(24); expect(p.name).not.toMatch(/\s{2}|^\s/)
        }))
        // F-B8-05 (fixed in 20261129000000): the name used to be btrim()-ed BEFORE left(..., 24)
        it('DB-SHR-11b a name cut at 24 characters has no trailing whitespace', plus(async (u) => {
            await save(u, 'ab cd '.repeat(10), 'a=1')
            expect((await presets(u))[0].name).not.toMatch(/\s$/)
        }))
        it('DB-SHR-12 same name (case-insensitive) updates the existing preset and returns the same id', plus(async (u) => {
            const id1 = await save(u, 'Poster', 'a=1'); const id2 = await save(u, 'poster', 'a=2')
            expect(id2).toBe(id1); const all = await presets(u); expect(all).toHaveLength(1); expect(all[0].q).toBe('a=2')
        }))
        it('DB-SHR-13 12 presets per user: the 13th -> preset_limit, but an existing name can still be updated', plus(async (u) => {
            for (let i = 0; i < 12; i++) await save(u, `p${i}`, `a=${i}`)
            await expect(attempt(() => save(u, 'one-too-many', 'a=1'))).rejects.toThrow(/preset_limit/)
            expect(await save(u, 'P3', 'a=999')).toBeTruthy(); expect(await presets(u)).toHaveLength(12)
        }))
        it.each([
            ['empty name', '', 'a=1'], ['blank name', '   ', 'a=1'], ['null name', null, 'a=1'], ['null query', 'ok', null],
            ['query with a space', 'ok', 'a=1 b=2'], ['query with <', 'ok', 'a=<x>'], ['query with /', 'ok', 'a=/x'], ['query 701 chars', 'ok', 'a='.padEnd(701, 'x')],
        ])('DB-SHR-14 invalid input (%s) returns null and stores nothing', async (_n, name, qs) => plus(async (u) => {
            expect(await save(u, name as string | null, qs as string | null)).toBeNull(); expect(await presets(u)).toEqual([])
        })({ skip: () => { } }))
        it('DB-SHR-15 query of 700 chars and the allowed set [A-Za-z0-9=&._%-] are accepted', plus(async (u) => {
            expect(await save(u, 'long', 'a='.padEnd(700, 'x'))).toBeTruthy()
            expect(await save(u, 'chars', 'k=A-z_0.9%20&b=2')).toBeTruthy()
        }))
        it('DB-SHR-16 Plus that already expired (period ended) is refused like a free user', plus(async (u) => {
            await q(`update public.subscriptions set current_period_start = now() - interval '3 days', current_period_end = now() - interval '1 hour' where user_id = $1`, [u])
            await expect(attempt(() => save(u, 'late', 'a=1'))).rejects.toThrow(/feature_required:share\.presets/)
        }))
    })
})
