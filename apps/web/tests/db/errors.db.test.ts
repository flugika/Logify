// apps/web/tests/db/errors.db.test.ts   P1  (not yet run against a real DB)
// 20261206000000_error_monitoring.sql + 20261208000000_error_ingest_hardening.sql: ingest (validation, grouping, reopen, rate limit), admin RPCs (admin only), purge, staff queue.
// ingest is called as postgres (its privileges are checked in DB-ERR-01). Admin RPCs run through act() as signed-in users.
import { randomBytes } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb, type Row } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB error monitoring (DB-ERR)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const NIL = '00000000-0000-4000-8000-000000000000'
    const E42501 = { code: '42501' }
    const fp = () => randomBytes(16).toString('hex')

    type O = { fp?: string; kind?: string; name?: string | null; msg?: string; stack?: string | null; url?: string | null; user?: string | null; ip?: string | null; ctx?: unknown }
    const ingest = async (o: O = {}): Promise<any> => (await q(
        'select public.error_ingest_svc($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid, $11, $12, $13::jsonb) as r',
        [o.fp ?? fp(), o.kind ?? 'client', o.name ?? 'TypeError', o.msg ?? 'boom', o.stack ?? 'TypeError: boom\n at f (/a.js:1:1)', 'f @ /a.js',
            o.url === undefined ? '/th/x' : o.url, 'th', 'abc1234', o.user ?? null, 'UA', o.ip ?? null, JSON.stringify(o.ctx ?? { source: 'boundary' })])).rows[0].r
    const group = (id: string) => one('select * from public.error_groups where id = $1', [id])
    const events = async (id: string) => (await q('select action, from_status, to_status, note, actor_id from public.error_events where group_id = $1 order by id', [id])).rows
    const mkAdmin = async (role: 'moderator' | 'admin' = 'admin') => { const u = await mkUser(role === 'admin' ? 'eadm' : 'emod'); await d.setRole(u, role); return u }
    const rpc = (u: string | null, sql: string, p: unknown[] = []) => act(u, async () => (await q(sql, p)).rows[0].r as any)
    const queue = (u: string) => rpc(u, 'select public.admin_errors_queue() as r') as Promise<any[]>
    const get = (u: string, id: string) => rpc(u, 'select public.admin_errors_get($1::uuid) as r', [id])
    const setStatus = (u: string, id: string, s: string, n: string | null = null) => rpc(u, 'select public.admin_errors_set_status($1::uuid, $2::text, $3::text) as r', [id, s, n])
    const note = (u: string, id: string, t: string) => rpc(u, 'select public.admin_errors_add_note($1::uuid, $2::text) as r', [id, t])
    const del = (u: string, id: string, t: string) => rpc(u, 'select public.admin_errors_delete($1::uuid, $2::text) as r', [id, t])

    describe('privileges', () => {
        it('DB-ERR-01 ingest / purge: service_role only; admin_errors_*: signed-in only; helpers closed', async () => {
            for (const f of ['error_ingest_svc', 'error_purge']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false); expect(r.svc).toBe(true) }
            }
            for (const f of ['queue', 'get', 'set_status', 'add_note', 'delete']) {
                const rows = await fnPrivs(d.client, `admin_errors_${f}`); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} auth`).toBe(true) }
            }
            for (const f of ['_error_guard', '_error_item']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon).toBe(false); expect(r.auth).toBe(false) }
            }
        })
        it('DB-ERR-02 clients have no privilege on the four tables; service_role has; RLS is on', async () => {
            for (const t of ['error_groups', 'error_occurrences', 'error_daily', 'error_events']) {
                for (const role of ['anon', 'authenticated']) for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'])
                    expect((await one('select has_table_privilege($1, $2, $3) as ok', [role, `public.${t}`, p])).ok, `${role} ${p} ${t}`).toBe(false)
                expect((await one(`select has_table_privilege('service_role', $1, 'SELECT') as ok`, [`public.${t}`])).ok).toBe(true)
                expect((await one('select relrowsecurity as on from pg_class where oid = $1::regclass', [`public.${t}`])).on, `${t} RLS`).toBe(true)
            }
        })
    })

    describe('error_ingest_svc', () => {
        it('DB-ERR-03 first event creates the group (new, count 1) + occurrence + daily; the same fingerprint counts up', () => inTx(async () => {
            const u = await mkUser('o'); const f = fp()
            const r1 = await ingest({ fp: f, user: u, ip: 'iph' })
            expect(r1).toMatchObject({ ok: true, is_new: true, reopened: false })
            expect(await group(r1.id)).toMatchObject({ fingerprint: f, kind: 'client', status: 'new', count: '1', last_url: '/th/x', last_locale: 'th', last_release: 'abc1234' })
            const r2 = await ingest({ fp: f, url: '/th/y' })
            expect(r2).toMatchObject({ ok: true, is_new: false, id: r1.id })
            expect(await group(r1.id)).toMatchObject({ count: '2', last_url: '/th/y' })
            const occ = (await q('select user_id, ctx from public.error_occurrences where group_id = $1 order by id', [r1.id])).rows
            expect(occ).toHaveLength(2); expect(occ[0]).toMatchObject({ user_id: u, ctx: { source: 'boundary' } })
            expect((await one(`select n from public.error_daily where group_id = $1 and day = (now() at time zone 'utc')::date`, [r1.id])).n).toBe(2)
        }))
        it.each([
            ['unknown kind', { kind: 'nope' }], ['short fingerprint', { fp: 'abc' }], ['upper-case fingerprint', { fp: 'A'.repeat(32) }],
            ['blank message', { msg: '   ' }],
        ])('DB-ERR-04 invalid: %s -> { code: "invalid" } and nothing stored', (_n, o) => inTx(async () => {
            const before = (await one('select count(*)::int as n from public.error_groups')).n
            expect(await ingest(o as O)).toEqual({ ok: false, code: 'invalid' })
            expect((await one('select count(*)::int as n from public.error_groups')).n).toBe(before)
        }))
        it('DB-ERR-05 non-object context -> {}; message is cut at 500', () => inTx(async () => {
            const r = await ingest({ ctx: [1, 2], msg: 'm'.repeat(700) })
            expect((await group(r.id)).message).toHaveLength(500)
            expect((await one('select ctx from public.error_occurrences where group_id = $1', [r.id])).ctx).toEqual({})
        }))
        it('DB-ERR-06 resolved reopens once (status new, reopened_at, one "reopen" event); acknowledged and ignored keep their status', () => inTx(async () => {
            const a = await mkAdmin(); const f = fp(); const { id } = await ingest({ fp: f })
            await setStatus(a, id, 'resolved')
            expect((await ingest({ fp: f })).reopened).toBe(true)
            expect(await group(id)).toMatchObject({ status: 'new' }); expect((await group(id)).reopened_at).toBeTruthy()
            expect((await ingest({ fp: f })).reopened).toBe(false)
            expect((await events(id)).filter((e) => e.action === 'reopen')).toEqual([{ action: 'reopen', from_status: 'resolved', to_status: 'new', note: null, actor_id: null }])
            for (const s of ['ack', 'ignored']) { await setStatus(a, id, s); await ingest({ fp: f }); expect((await group(id)).status).toBe(s) }
        }))
        it('DB-ERR-07 keeps only the latest 20 occurrences per group while the counter keeps counting', () => inTx(async () => {
            const f = fp(); let id = ''
            for (let i = 0; i < 25; i++) id = (await ingest({ fp: f })).id
            expect((await one('select count(*)::int as n from public.error_occurrences where group_id = $1', [id])).n).toBe(20)
            expect((await group(id)).count).toBe('25')
        }))
        it('DB-ERR-08 rate limit per source: 20 per minute, the 21st -> rate_limited; no ip = no per-source limit', () => inTx(async () => {
            const ip = `iph-${fp()}`
            for (let i = 0; i < 20; i++) expect((await ingest({ ip })).ok, `call ${i + 1}`).toBe(true)
            expect(await ingest({ ip })).toEqual({ ok: false, code: 'rate_limited' })
            expect((await ingest({ ip: `other-${fp()}` })).ok).toBe(true)
            expect((await ingest()).ok).toBe(true)
        }))
        it('DB-ERR-09 deleting the user keeps the occurrence (user_id -> null)', () => inTx(async () => {
            const u = await mkUser('o'); const { id } = await ingest({ user: u })
            await q('delete from auth.users where id = $1', [u])
            expect((await one('select user_id from public.error_occurrences where group_id = $1', [id])).user_id).toBeNull()
        }))
        it('DB-ERR-10 new CLIENT groups are capped at 30/min (anti-flood); known groups and server-side errors are unaffected', () => inTx(async () => {
            const known = fp()
            expect((await ingest({ fp: known })).ok).toBe(true)
            for (let i = 0; i < 29; i++) expect((await ingest()).ok, `new group ${i + 2}`).toBe(true)
            expect(await ingest()).toEqual({ ok: false, code: 'rate_limited' })
            expect((await ingest({ fp: known })).ok).toBe(true)
            expect((await ingest({ kind: 'server' })).ok).toBe(true)
        }), 60_000)
        it('DB-ERR-11 client and server error traffic use separate global buckets', () => inTx(async () => {
            await ingest({ kind: 'server' }); await ingest()
            const keys = (await q(`select key from public.rate_limits where key like 'err:all:%' order by key`)).rows.map((r) => r.key as string)
            expect(keys).toEqual(expect.arrayContaining(['err:all:client', 'err:all:server']))
            expect(keys).not.toContain('err:all')
        }))
    })

    describe('admin RPCs', () => {
        it('DB-ERR-20 every admin_errors_* call is refused (42501) for plain users, moderators and anon', () => inTx(async () => {
            const { id } = await ingest()
            const [plain, mod] = [await mkUser('u'), await mkAdmin('moderator')]
            const calls: [string, unknown[]][] = [
                ['admin_errors_queue()', []], ['admin_errors_get($1::uuid)', [id]], ['admin_errors_set_status($1::uuid, \'ack\', null)', [id]],
                ['admin_errors_add_note($1::uuid, \'hello\')', [id]], ['admin_errors_delete($1::uuid, \'because\')', [id]]]
            for (const who of [plain, mod, null])
                for (const [sql, p] of calls)
                    await expect(attempt(() => rpc(who, `select public.${sql} as r`, p)), `${who ?? 'anon'} ${sql}`).rejects.toMatchObject(E42501)
            expect((await group(id)).status).toBe('new')
        }))
        it('DB-ERR-21 queue: open groups first then latest; item keys fixed (no stack); spark has 14 days ending today', () => inTx(async () => {
            const a = await mkAdmin()
            const [g1, g2, g3] = [await ingest(), await ingest(), await ingest()]
            await setStatus(a, g3.id, 'resolved')
            await q(`update public.error_groups set last_seen = now() - interval '1 hour' where id = $1`, [g1.id])
            const mine = (await queue(a)).filter((x) => [g1.id, g2.id, g3.id].includes(x.id))
            expect(mine.map((x) => x.id)).toEqual([g2.id, g1.id, g3.id])
            expect(Object.keys(mine[0]).sort()).toEqual(['count', 'first_seen', 'id', 'kind', 'last_locale', 'last_release', 'last_seen', 'last_url', 'message', 'name', 'reopened_at', 'spark', 'status', 'top_frame'])
            expect(mine[0].spark).toHaveLength(14); expect(mine[0].spark[13]).toBe(1); expect(mine[0].spark[0]).toBe(0)
        }))
        it('DB-ERR-22 get: stack, occurrences (with author), events; unknown id -> error_not_found', () => inTx(async () => {
            const [a, u] = [await mkAdmin(), await mkUser('o')]
            const { id } = await ingest({ user: u, stack: 'S\n at x (/x.js:1:1)' })
            await note(a, id, 'looked at it')
            const r = await get(a, id)
            expect(Object.keys(r).sort()).toEqual(['events', 'item', 'occurrences', 'stack'])
            expect(r.stack).toContain('at x'); expect(r.occurrences[0].user).toMatchObject({ username: expect.any(String) })
            expect(r.events.map((e: any) => e.action)).toEqual(['note'])
            await expect(attempt(() => get(a, NIL))).rejects.toThrow(/error_not_found/)
        }))
        it('DB-ERR-23 set_status logs from/to + note; same status = no event; bad status / unknown id raise', () => inTx(async () => {
            const [a, { id }] = [await mkAdmin(), await ingest()]
            await setStatus(a, id, 'ack', `  ${'n'.repeat(600)}  `)
            expect((await events(id)).at(-1)).toMatchObject({ action: 'status', from_status: 'new', to_status: 'ack', actor_id: a })
            expect((await events(id)).at(-1)!.note).toHaveLength(500)
            const n = (await events(id)).length; await setStatus(a, id, 'ack'); expect(await events(id)).toHaveLength(n)
            await expect(attempt(() => setStatus(a, id, 'bogus'))).rejects.toThrow(/bad_status/)
            await expect(attempt(() => setStatus(a, NIL, 'ack'))).rejects.toThrow(/error_not_found/)
        }))
        it('DB-ERR-24 add_note: trimmed, cut at 1000, empty -> note_required, unknown -> error_not_found; status untouched', () => inTx(async () => {
            const [a, { id }] = [await mkAdmin(), await ingest()]
            await note(a, id, `  ${'z'.repeat(1200)}  `)
            expect((await events(id)).at(-1)!.note).toHaveLength(1000)
            await expect(attempt(() => note(a, id, '   '))).rejects.toThrow(/note_required/)
            await expect(attempt(() => note(a, NIL, 'x'))).rejects.toThrow(/error_not_found/)
            expect((await group(id)).status).toBe('new')
        }))
        it('DB-ERR-25 delete: reason >= 3 chars, removes the group and its children, writes moderation_log; second delete -> error_not_found', () => inTx(async () => {
            const [a, { id }] = [await mkAdmin(), await ingest()]
            await expect(attempt(() => del(a, id, 'ab'))).rejects.toThrow(/note_required/)
            expect(await del(a, id, 'noise')).toEqual({ id })
            expect(await group(id)).toBeUndefined()
            for (const t of ['error_occurrences', 'error_daily', 'error_events'])
                expect((await one(`select count(*)::int as n from public.${t} where group_id = $1`, [id])).n, t).toBe(0)
            expect((await one(`select count(*)::int as n from public.moderation_log where action = 'error_delete' and target_id = $1`, [id])).n).toBe(1)
            await expect(attempt(() => del(a, id, 'again'))).rejects.toThrow(/error_not_found/)
        }))
    })

    describe('retention / staff queue', () => {
        it('DB-ERR-30 error_purge: old occurrences + old closed groups + 90-day-silent groups go; recent and open ones stay', () => inTx(async () => {
            const a = await mkAdmin()
            const [oldClosed, oldOpen, silent, fresh] = [await ingest(), await ingest(), await ingest(), await ingest()]
            await setStatus(a, oldClosed.id, 'resolved')
            await q(`update public.error_groups set last_seen = now() - interval '31 days' where id = any($1::uuid[])`, [[oldClosed.id, oldOpen.id]])
            await q(`update public.error_groups set last_seen = now() - interval '91 days' where id = $1`, [silent.id])
            await q(`update public.error_occurrences set at = now() - interval '31 days' where group_id = $1`, [fresh.id])
            await q('select public.error_purge()')
            const left = async (id: string) => !!(await group(id))
            expect([await left(oldClosed.id), await left(oldOpen.id), await left(silent.id), await left(fresh.id)]).toEqual([false, true, false, true])
            expect((await one('select count(*)::int as n from public.error_occurrences where group_id = $1', [fresh.id])).n).toBe(0)
        }))
        it('DB-ERR-31 staff_queue_counts: errors_new only for admins; counts groups still "new"', () => inTx(async () => {
            const [a, m] = [await mkAdmin(), await mkAdmin('moderator')]
            const { id } = await ingest()
            const expected = (await one(`select count(*)::int as n from public.error_groups where status = 'new'`)).n
            expect((await rpc(a, 'select public.staff_queue_counts() as r')).errors_new).toBe(expected)
            expect((await rpc(m, 'select public.staff_queue_counts() as r')).errors_new).toBeUndefined()
            await setStatus(a, id, 'ack')
            expect((await rpc(a, 'select public.staff_queue_counts() as r')).errors_new).toBe(expected - 1)
        }))
        it('DB-ERR-32 staff_push_collect reports a new error group for the admin audience', () => inTx(async () => {
            await q(`insert into public.staff_push_state (kind, last_count, last_pushed_at) values ('errors_new', 0, null)
                     on conflict (kind) do update set last_count = 0, last_pushed_at = null`)
            await ingest()
            const hits = (await q('select public.staff_push_collect() as r')).rows[0].r as any[]
            expect(hits.find((h) => h.kind === 'errors_new')).toMatchObject({ audience: 'admin' })
        }))
    })
})
