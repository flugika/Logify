// apps/web/tests/db/api-monitoring.db.test.ts   P1  (not yet run against a real DB)
// 20261207000000_api_monitoring.sql: ingest (merge, validation, slow trim), summary (_api_summary), admin guard, log tail, purge.
import { randomBytes } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb, type Row } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB api monitoring (DB-API)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const E42501 = { code: '42501' }
    const rid = () => randomBytes(4).toString('hex')

    type R = { route: string; method?: string; status: number; n: number; sum_ms?: number; max_ms?: number; buckets?: number[] }
    const row = (r: R) => ({ method: 'GET', sum_ms: r.n * 100, max_ms: 200, buckets: [0, 0, r.n, 0, 0, 0, 0], ...r })
    const ingest = async (rows: unknown, slow: unknown = []): Promise<any> =>
        (await q('select public.api_stats_ingest_svc($1::jsonb, $2::jsonb) as r', [JSON.stringify(rows), JSON.stringify(slow)])).rows[0].r
    const summary = async (min = 15): Promise<any> => (await q('select public.api_summary_svc($1) as r', [min])).rows[0].r
    const mkAdmin = async (role: 'moderator' | 'admin' = 'admin') => { const u = await mkUser(role === 'admin' ? 'aadm' : 'amod'); await d.setRole(u, role); return u }
    const rpc = (u: string | null, sql: string, p: unknown[] = []) => act(u, async () => (await q(sql, p)).rows[0].r as any)
    const errIngest = async (): Promise<any> => (await q(
        `select public.error_ingest_svc($1, 'client', 'TypeError', 'tail test', 'S', 'f @ /a.js', '/th/x', 'th', 'abc', null, 'UA', null, '{}'::jsonb) as r`,
        [randomBytes(16).toString('hex')])).rows[0].r

    describe('privileges', () => {
        it('DB-API-01 ingest / summary_svc / purge: service_role only; admin_api_summary + admin_errors_tail: signed-in; helpers closed; tables closed', async () => {
            for (const f of ['api_stats_ingest_svc', 'api_summary_svc', 'api_stats_purge']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false); expect(r.svc).toBe(true) }
            }
            for (const f of ['admin_api_summary', 'admin_errors_tail']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(true) }
            }
            for (const f of ['_api_summary', '_hist_pct']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false) }
            }
            for (const t of ['api_stats_minute', 'api_slow']) {
                for (const role of ['anon', 'authenticated']) for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'])
                    expect((await one('select has_table_privilege($1, $2, $3) as ok', [role, `public.${t}`, p])).ok, `${role} ${p} ${t}`).toBe(false)
                expect((await one('select relrowsecurity as on from pg_class where oid = $1::regclass', [`public.${t}`])).on).toBe(true)
            }
        })
    })

    describe('_hist_pct', () => {
        it('DB-API-02 interpolates inside the bucket, never exceeds the observed max, null for no data', async () => {
            const p = async (b: number[], mx: number | null, pct: number) => (await one('select public._hist_pct($1::bigint[], $2::int, $3::numeric) as v', [b, mx, pct])).v as number | null
            expect(await p([0, 0, 100, 0, 0, 0, 0], 240, 0.5)).toBeGreaterThan(100)
            expect(await p([0, 0, 100, 0, 0, 0, 0], 240, 0.99)).toBeLessThanOrEqual(240)
            expect(await p([10, 0, 0, 0, 0, 0, 0], 40, 0.95)).toBeLessThanOrEqual(40)
            expect(await p([0, 0, 0, 0, 0, 0, 5], 9000, 0.5)).toBeGreaterThan(2500)
            expect(await p([0, 0, 0, 0, 0, 0, 0], 0, 0.5)).toBeNull()
            expect(await p([1, 2], 10, 0.5)).toBeNull()
        })
    })

    describe('api_stats_ingest_svc', () => {
        it('DB-API-03 merges the same minute/route/method/status: counts, sums, max and histogram are added', () => inTx(async () => {
            const route = `/dbt/${rid()}`
            expect(await ingest([row({ route, status: 200, n: 3, sum_ms: 300, max_ms: 120, buckets: [0, 3, 0, 0, 0, 0, 0] })])).toMatchObject({ ok: true, rows: 1, skipped: 0 })
            await ingest([row({ route, status: 200, n: 2, sum_ms: 900, max_ms: 480, buckets: [0, 0, 0, 2, 0, 0, 0] })])
            const r = await one('select n, sum_ms, max_ms, buckets from public.api_stats_minute where route = $1', [route])
            expect(r).toMatchObject({ n: 5, sum_ms: '1200', max_ms: 480, buckets: [0, 3, 0, 2, 0, 0, 0] })
            await ingest([row({ route, status: 500, n: 1 })])
            expect((await one('select count(*)::int as n from public.api_stats_minute where route = $1', [route])).n).toBe(2)
        }))
        it('DB-API-04 invalid rows are skipped and counted; a non-array is rejected', () => inTx(async () => {
            const route = `/dbt/${rid()}`
            const bad = [
                row({ route: 'no-slash', status: 200, n: 1 }), row({ route, method: 'TRACE', status: 200, n: 1 }), row({ route, status: 99, n: 1 }),
                row({ route, status: 200, n: 0 }), row({ route, status: 200, n: 1, buckets: [1, 2] }), row({ route, status: 200, n: 1, buckets: [-1, 0, 0, 0, 0, 0, 0] }),
                row({ route: '/bad route?x=1', status: 200, n: 1 }),
            ]
            expect(await ingest([...bad, row({ route, status: 200, n: 4 })])).toMatchObject({ ok: true, rows: 1, skipped: 7 })
            expect((await one('select count(*)::int as n from public.api_stats_minute where route = $1', [route])).n).toBe(1)
            expect(await ingest({ not: 'an array' })).toEqual({ ok: false, code: 'invalid' })
            expect(await ingest('x')).toEqual({ ok: false, code: 'invalid' })
        }))
        it('DB-API-05 slow samples are stored (valid ones only) and trimmed to the newest 300', () => inTx(async () => {
            const route = `/dbt/${rid()}`
            await ingest([], [{ route, method: 'POST', status: 200, ms: 2000 }, { route: 'bad', method: 'GET', status: 200, ms: 5 }])
            expect((await one('select count(*)::int as n from public.api_slow where route = $1', [route])).n).toBe(1)
            const batch = Array.from({ length: 50 }, () => ({ route, method: 'GET', status: 200, ms: 1600 }))
            for (let i = 0; i < 7; i++) await ingest([], batch)
            expect((await one('select count(*)::int as n from public.api_slow')).n).toBeLessThanOrEqual(300)
        }))
    })

    describe('summary', () => {
        it('DB-API-06 totals, per-route counts/percentiles, status breakdown, timeline and alerts', () => inTx(async () => {
            const bad = `/dbt/bad-${rid()}`, good = `/dbt/good-${rid()}`
            await ingest([
                row({ route: good, status: 200, n: 30, sum_ms: 4500, max_ms: 240, buckets: [0, 0, 30, 0, 0, 0, 0] }),
                row({ route: bad, status: 200, n: 24, sum_ms: 24 * 3000, max_ms: 5000, buckets: [0, 0, 0, 0, 0, 0, 24] }),
                row({ route: bad, status: 404, n: 4, sum_ms: 40, max_ms: 20, buckets: [4, 0, 0, 0, 0, 0, 0] }),
                row({ route: bad, status: 500, n: 6, sum_ms: 600, max_ms: 300, buckets: [0, 0, 0, 6, 0, 0, 0] }),
            ])
            const s = await summary(15)
            expect(Object.keys(s).sort()).toEqual(['alerts', 'bin_minutes', 'by_status', 'generated_at', 'routes', 'slow', 'timeline', 'totals', 'window_minutes'])
            expect(s.window_minutes).toBe(15)
            expect(s.totals.n).toBeGreaterThanOrEqual(64); expect(s.totals.s4xx).toBeGreaterThanOrEqual(4); expect(s.totals.s5xx).toBeGreaterThanOrEqual(6)
            const g = s.routes.find((r: any) => r.route === good), b = s.routes.find((r: any) => r.route === bad)
            expect(g).toMatchObject({ method: 'GET', n: 30, e4xx: 0, e5xx: 0, avg_ms: 150, max_ms: 240 })
            expect(g.p95_ms).toBeGreaterThan(100); expect(g.p95_ms).toBeLessThanOrEqual(240)
            expect(b).toMatchObject({ n: 34, e4xx: 4, e5xx: 6 }); expect(b.p95_ms).toBeGreaterThan(2500)
            expect(s.by_status.map((x: any) => x.status)).toEqual(expect.arrayContaining([200, 404, 500]))
            expect(s.timeline.length).toBeGreaterThan(0); expect(Object.keys(s.timeline[0]).sort()).toEqual(['n', 's2', 's3', 's4', 's5', 't'])
            const types = s.alerts.filter((a: any) => a.route === bad).map((a: any) => a.type).sort()
            expect(types).toEqual(['5xx_rate', 'slow'])
            expect(s.alerts.some((a: any) => a.route === good)).toBe(false)
        }))
        it('DB-API-07 window is clamped (5 min .. 7 days) and old buckets fall outside a short window', () => inTx(async () => {
            const route = `/dbt/${rid()}`
            await ingest([row({ route, status: 200, n: 5 })])
            await q(`update public.api_stats_minute set minute = now() - interval '3 hours' where route = $1`, [route])
            expect((await summary(60)).routes.some((r: any) => r.route === route)).toBe(false)
            expect((await summary(360)).routes.some((r: any) => r.route === route)).toBe(true)
            expect((await summary(1)).window_minutes).toBe(5); expect((await summary(999999)).window_minutes).toBe(10080)
        }))
        it('DB-API-08 admin_api_summary is admin only (42501 for users, moderators and anon)', () => inTx(async () => {
            const [plain, mod, adm] = [await mkUser('u'), await mkAdmin('moderator'), await mkAdmin()]
            for (const who of [plain, mod, null]) await expect(attempt(() => rpc(who, 'select public.admin_api_summary(60) as r'))).rejects.toMatchObject(E42501)
            expect((await rpc(adm, 'select public.admin_api_summary(60) as r')).totals).toBeTruthy()
        }))
    })

    describe('admin_errors_tail', () => {
        it('DB-API-09 first call = newest lines oldest-first; with a cursor only newer ones; admin only', () => inTx(async () => {
            const [adm, mod] = [await mkAdmin(), await mkAdmin('moderator')]
            await errIngest(); await errIngest(); await errIngest()
            const tail = (u: string | null, after: number, lim = 100) => rpc(u, 'select public.admin_errors_tail($1::bigint, $2::int) as r', [after, lim]) as Promise<any[]>
            const a = await tail(adm, 0, 2)
            expect(a).toHaveLength(2); expect(a[0].id).toBeLessThan(a[1].id)
            expect(Object.keys(a[0]).sort()).toEqual(['at', 'count', 'fp', 'group_id', 'id', 'kind', 'locale', 'message', 'name', 'release', 'status', 'url'])
            const newest = a[1].id
            await errIngest()
            const b = await tail(adm, newest)
            expect(b).toHaveLength(1); expect(b[0].id).toBeGreaterThan(newest)
            expect(await tail(adm, b[0].id)).toEqual([])
            await expect(attempt(() => tail(mod, 0))).rejects.toMatchObject(E42501)
            await expect(attempt(() => tail(null, 0))).rejects.toMatchObject(E42501)
        }))
    })

    describe('retention', () => {
        it('DB-API-10 api_stats_purge removes buckets and slow samples older than 14 days', () => inTx(async () => {
            const [oldR, newR] = [`/dbt/old-${rid()}`, `/dbt/new-${rid()}`]
            await ingest([row({ route: oldR, status: 200, n: 1 }), row({ route: newR, status: 200, n: 1 })], [{ route: oldR, method: 'GET', status: 200, ms: 2000 }])
            await q(`update public.api_stats_minute set minute = now() - interval '15 days' where route = $1`, [oldR])
            await q(`update public.api_slow set at = now() - interval '15 days' where route = $1`, [oldR])
            await q('select public.api_stats_purge()')
            const left = async (r: string) => (await one('select count(*)::int as n from public.api_stats_minute where route = $1', [r])).n
            expect([await left(oldR), await left(newR)]).toEqual([0, 1])
            expect((await one('select count(*)::int as n from public.api_slow where route = $1', [oldR])).n).toBe(0)
        }))
    })
})
