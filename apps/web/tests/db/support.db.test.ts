// apps/web/tests/db/support.db.test.ts   P1  (not yet run against a real DB)
// 20261123000001_support.sql + 20261123000004_support_read_split.sql: submit (rate limit 3 levels, dedupe), staff RPCs, read-split, event log.
// submit is called as postgres (its privileges are checked in DB-SUP-01). Staff RPCs run through act() (no rollback) as signed-in users.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, fnPrivs, useDb, type Row } from './_helpers'
import { makeAct } from './_act'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!DB_URL)('DB support tickets (DB-SUP)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const NIL = '00000000-0000-4000-8000-000000000000'
    const E42501 = { code: '42501' }

    let n = 0
    type O = { kind?: string; subject?: string; body?: string; email?: string | null; locale?: string; ctx?: unknown; ip?: string | null }
    const submit = async (u: string | null, o: O = {}): Promise<any> => {
        n++
        return (await q('select public.support_submit_svc($1::uuid, $2, $3, $4, $5, $6, $7::jsonb, $8) as r', [
            u, o.kind ?? 'bug', o.subject ?? `dbt subject ${n}`, o.body ?? `dbt body number ${n} is long enough`,
            o.email ?? null, o.locale ?? 'th', JSON.stringify(o.ctx ?? {}), o.ip ?? null])).rows[0].r
    }
    /** New ticket from a brand-new author (one author per ticket keeps the per-user rate limit out of the way). */
    const mkTicket = async (o: O = {}) => {
        const author = await mkUser('s')
        const r = await submit(author, o)
        expect(r.ok, JSON.stringify(r)).toBe(true)
        return { author, id: (await one('select id from public.support_tickets where ref = $1', [r.ref])).id as string, ref: r.ref as string }
    }
    const mkStaff = async (role: 'moderator' | 'admin' = 'moderator') => { const u = await mkUser(role === 'admin' ? 'adm' : 'mod'); await d.setRole(u, role); return u }
    const ticket = (id: string) => one('select * from public.support_tickets where id = $1', [id])
    const events = async (id: string) => (await q('select action, from_status, to_status, note, actor_id from public.support_events where ticket_id = $1 order by id', [id])).rows
    const rpc = (u: string | null, sql: string, p: unknown[] = []) => act(u, async () => (await q(sql, p)).rows[0].r as any)
    const get = (u: string, id: string) => rpc(u, 'select public.admin_support_get($1::uuid) as r', [id])
    const markRead = (u: string, id: string) => rpc(u, 'select public.admin_support_mark_read($1::uuid) as r', [id])
    const reveal = (u: string, id: string) => rpc(u, 'select public.admin_support_reveal_email($1::uuid) as r', [id]) as Promise<string | null>
    const setStatus = (u: string, id: string, s: string, note: string | null = null) => rpc(u, 'select public.admin_support_set_status($1::uuid, $2::text, $3::text) as r', [id, s, note])
    const setPrio = (u: string, id: string, p: string) => rpc(u, 'select public.admin_support_set_priority($1::uuid, $2::text) as r', [id, p])
    const assign = (u: string, id: string, who: string | null) => rpc(u, 'select public.admin_support_assign($1::uuid, $2::uuid) as r', [id, who])
    const note = (u: string, id: string, t: string) => rpc(u, 'select public.admin_support_add_note($1::uuid, $2::text) as r', [id, t])
    const del = (u: string, id: string, t: string) => rpc(u, 'select public.admin_support_delete($1::uuid, $2::text) as r', [id, t])
    const restore = (u: string, id: string) => rpc(u, 'select public.admin_support_restore($1::uuid) as r', [id])
    const queue = (u: string, deleted = false) => rpc(u, 'select public.admin_support_queue($1::boolean) as r', [deleted]) as Promise<any[]>

    describe('privileges / closed tables', () => {
        it('DB-SUP-01 submit is service_role only; admin_support_* are for signed-in users (staff check is inside); helpers are not RPCs', async () => {
            for (const r of await fnPrivs(d.client, 'support_submit_svc')) { expect(r.anon).toBe(false); expect(r.auth).toBe(false); expect(r.svc).toBe(true) }
            for (const f of ['queue', 'get', 'mark_read', 'reveal_email', 'set_status', 'set_priority', 'assign', 'add_note', 'delete', 'restore', 'staff', 'counts']) {
                const rows = await fnPrivs(d.client, `admin_support_${f}`)
                expect(rows.length, `admin_support_${f} not found`).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} authenticated`).toBe(true) }
            }
            for (const f of ['_support_ref', '_support_event', '_support_item', '_support_guard', 'support_events_immutable']) {
                const rows = await fnPrivs(d.client, f); expect(rows.length, f).toBeGreaterThan(0)
                for (const r of rows) { expect(r.anon, `${r.sig} anon`).toBe(false); expect(r.auth, `${r.sig} authenticated`).toBe(false) }
            }
        })
        it('DB-SUP-02 clients have no privilege at all on support_tickets / support_events; service_role has', async () => {
            for (const t of ['support_tickets', 'support_events']) {
                for (const role of ['anon', 'authenticated']) for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'])
                    expect((await one('select has_table_privilege($1, $2, $3) as ok', [role, `public.${t}`, p])).ok, `${role} ${p} ${t}`).toBe(false)
                expect((await one(`select has_table_privilege('service_role', $1, 'SELECT') as ok`, [`public.${t}`])).ok).toBe(true)
            }
        })
    })

    describe('support_submit_svc', () => {
        it('DB-SUP-03 happy path: ref LG-YYMM-XXXX, status new / priority normal, linked to the author, "created" event without actor', () => inTx(async () => {
            const { author, id, ref } = await mkTicket({ email: ' Foo@Example.TEST ', locale: 'en', ctx: { page: '/x' }, ip: 'iphash1' })
            expect(ref).toMatch(/^LG-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/)
            expect(await ticket(id)).toMatchObject({ user_id: author, status: 'new', priority: 'normal', email: 'foo@example.test', locale: 'en', context: { page: '/x' }, ip_hash: 'iphash1', kind: 'bug' })
            expect(await events(id)).toEqual([{ action: 'created', from_status: null, to_status: 'new', note: null, actor_id: null }])
        }))
        it.each([
            ['unknown kind', { kind: 'spam' }], ['empty kind', { kind: '' }], ['subject 2 chars', { subject: 'ab' }],
            ['subject only spaces around 2 chars', { subject: '   ab   ' }], ['subject 121 chars', { subject: 'x'.repeat(121) }],
            ['body 9 chars', { body: '123456789' }], ['body 4001 chars', { body: 'x'.repeat(4001) }],
        ])('DB-SUP-04 invalid: %s -> { code: "invalid" } and nothing stored', (_n, o) => inTx(async () => {
            const u = await mkUser('s')
            expect(await submit(u, o as O)).toEqual({ ok: false, code: 'invalid' })
            expect((await one('select count(*)::int as n from public.support_tickets where user_id = $1', [u])).n).toBe(0)
        }))
        it('DB-SUP-05 boundaries: subject 3 / 120 and body 10 / 4000 are accepted', () => inTx(async () => {
            const u = await mkUser('s')
            expect((await submit(u, { subject: 'abc', body: '1234567890' })).ok).toBe(true)
            expect((await submit(u, { subject: 'x'.repeat(120), body: 'y'.repeat(4000) })).ok).toBe(true)
        }))
        it('DB-SUP-06 email: malformed -> "email"; blank -> stored as null', () => inTx(async () => {
            const u = await mkUser('s')
            expect(await submit(u, { email: 'not-an-email' })).toEqual({ ok: false, code: 'email' })
            expect(await submit(u, { email: 'a b@c.d' })).toEqual({ ok: false, code: 'email' })
            const r = await submit(u, { email: '   ' })
            expect((await one('select email from public.support_tickets where ref = $1', [r.ref])).email).toBeNull()
        }))
        it('DB-SUP-07 login required: null / unknown / soft-deleted user -> "login"', () => inTx(async () => {
            const gone = await mkUser('g'); await q('update public.users set deleted_at = now() where id = $1', [gone])
            for (const u of [null, NIL, gone]) expect(await submit(u)).toEqual({ ok: false, code: 'login' })
        }))
        it('DB-SUP-08 normalisation: unknown locale -> th; non-object or > 2 KB context -> {}', () => inTx(async () => {
            const row = async (o: O) => one('select locale, context from public.support_tickets where ref = $1', [(await submit(await mkUser('s'), o)).ref])
            expect(await row({ locale: 'fr' })).toEqual({ locale: 'th', context: {} })
            expect((await row({ ctx: [1, 2] })).context).toEqual({})
            expect((await row({ ctx: { blob: 'x'.repeat(3000) } })).context).toEqual({})
            expect((await row({ ctx: { a: 1 } })).context).toEqual({ a: 1 })
        }))
        it('DB-SUP-09 same content from the same author within 10 min returns the old ref (duplicate); another author or after 10 min creates a new ticket', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            const o = { subject: 'same subject', body: 'same body, long enough' }
            const r1 = await submit(a, o); const r2 = await submit(a, o)
            expect(r2).toEqual({ ok: true, ref: r1.ref, duplicate: true })
            expect((await submit(b, o)).ref).not.toBe(r1.ref)
            await q(`update public.support_tickets set created_at = now() - interval '11 minutes' where ref = $1`, [r1.ref])
            const r3 = await submit(a, o)
            expect(r3.ok).toBe(true); expect(r3.duplicate).toBeUndefined(); expect(r3.ref).not.toBe(r1.ref)
        }))
        it('DB-SUP-10 rate limit per author: 3 per minute, the 4th -> rate_limited', () => inTx(async () => {
            const u = await mkUser('s')
            expect([(await submit(u)).ok, (await submit(u)).ok, (await submit(u)).ok]).toEqual([true, true, true])
            expect(await submit(u)).toEqual({ ok: false, code: 'rate_limited' })
        }))
        it('DB-SUP-11 rate limit per IP hash: 2 per minute across different authors; no IP = no IP limit', () => inTx(async () => {
            const [a, b, c] = [await mkUser('a'), await mkUser('b'), await mkUser('c')]
            expect((await submit(a, { ip: 'iph' })).ok).toBe(true); expect((await submit(b, { ip: 'iph' })).ok).toBe(true)
            expect(await submit(c, { ip: 'iph' })).toEqual({ ok: false, code: 'rate_limited' })
            expect((await submit(c, { ip: 'other' })).ok).toBe(true)
            expect((await submit(c)).ok).toBe(true)
        }))
        it('DB-SUP-12 rate limit per e-mail: 5 per day over different authors, the 6th -> rate_limited', () => inTx(async () => {
            const res: boolean[] = []
            for (let i = 0; i < 6; i++) res.push((await submit(await mkUser('e'), { email: 'same@example.test' })).ok)
            expect(res).toEqual([true, true, true, true, true, false])
        }))
        it('DB-SUP-13 system-wide ceiling: 30 per minute, the 31st author -> rate_limited', () => inTx(async () => {
            for (let i = 0; i < 30; i++) expect((await submit(await mkUser('x'))).ok, `call ${i + 1}`).toBe(true)
            expect(await submit(await mkUser('x'))).toEqual({ ok: false, code: 'rate_limited' })
        }), 60_000)
    })

    describe('guard: staff only', () => {
        it('DB-SUP-20 every admin_support_* call is refused (42501) for a signed-in non-staff user and for anon', () => inTx(async () => {
            const [{ id }, plain] = [await mkTicket(), await mkUser('u')]
            const calls: [string, unknown[]][] = [
                ['admin_support_queue($1::boolean)', [false]], ['admin_support_get($1::uuid)', [id]], ['admin_support_mark_read($1::uuid)', [id]],
                ['admin_support_reveal_email($1::uuid)', [id]], ['admin_support_set_status($1::uuid, \'read\', null)', [id]], ['admin_support_set_priority($1::uuid, \'high\')', [id]],
                ['admin_support_assign($1::uuid, null)', [id]], ['admin_support_add_note($1::uuid, \'hello\')', [id]], ['admin_support_delete($1::uuid, \'because\')', [id]],
                ['admin_support_restore($1::uuid)', [id]], ['admin_support_staff()', []], ['admin_support_counts()', []]]
            for (const who of [plain, null])
                for (const [sql, p] of calls)
                    await expect(attempt(() => rpc(who, `select public.${sql} as r`, p)), `${who ? 'user' : 'anon'} ${sql}`).rejects.toMatchObject(E42501)
            expect((await ticket(id)).status).toBe('new')
        }))
        it('DB-SUP-21 the trash (queue(true), delete, restore) is admin only; a moderator gets 42501', () => inTx(async () => {
            const [{ id }, m, a] = [await mkTicket(), await mkStaff(), await mkStaff('admin')]
            await expect(attempt(() => queue(m, true))).rejects.toMatchObject(E42501)
            await expect(attempt(() => del(m, id, 'no rights'))).rejects.toMatchObject(E42501)
            await expect(attempt(() => restore(m, id))).rejects.toMatchObject(E42501)
            expect(await queue(a, true)).toBeInstanceOf(Array)
        }))
    })

    describe('queue / get / mark_read / reveal_email (read split)', () => {
        it('DB-SUP-22 queue: newest first, no deleted, item keys fixed, preview is whitespace-collapsed and cut at 140, no e-mail / body', () => inTx(async () => {
            const m = await mkStaff()
            const [t1, t2, t3] = [await mkTicket({ body: `line1\n\n   line2 ${'x'.repeat(200)}`, email: 'q@example.test' }), await mkTicket(), await mkTicket()]
            await q(`update public.support_tickets set created_at = now() - interval '1 day' where id = $1`, [t1.id])
            await q(`update public.support_tickets set deleted_at = now() where id = $1`, [t3.id])
            const mine = (await queue(m)).filter((x) => [t1.id, t2.id, t3.id].includes(x.id))
            expect(mine.map((x) => x.id)).toEqual([t2.id, t1.id])
            expect(Object.keys(mine[1]).sort()).toEqual(['assignee_id', 'assignee_name', 'created_at', 'deleted_at', 'handled_at', 'has_user', 'id', 'kind', 'preview', 'priority', 'read_at', 'ref', 'status', 'subject', 'updated_at'])
            expect(mine[1].preview).toHaveLength(140); expect(mine[1].preview.startsWith('line1 line2 x')).toBe(true)
            expect(mine[1].has_user).toBe(true)
            expect(JSON.stringify(mine)).not.toContain('q@example.test')
        }))
        it('DB-SUP-23 get is read-only: status stays new, no event is written, e-mail is NOT returned (only has_email)', () => inTx(async () => {
            const m = await mkStaff(); const { id, author } = await mkTicket({ email: 'secret@example.test', ctx: { page: '/p' } })
            const r = await get(m, id); await get(m, id)
            expect(Object.keys(r).sort()).toEqual(['author', 'body', 'context', 'events', 'has_email', 'item', 'locale'])
            expect(r.has_email).toBe(true); expect(JSON.stringify(r)).not.toContain('secret@example.test')
            expect(r.author).toMatchObject({ username: expect.any(String) }); expect(r.context).toEqual({ page: '/p' })
            expect(r.events.map((e: any) => e.action)).toEqual(['created'])
            expect((await ticket(id)).status).toBe('new'); expect(await events(id)).toHaveLength(1)
            expect(author).toBeTruthy()
        }))
        it('DB-SUP-24 get: unknown id and (for a moderator) a deleted ticket -> ticket_not_found; an admin can still open the deleted one', () => inTx(async () => {
            const [m, a, { id }] = [await mkStaff(), await mkStaff('admin'), await mkTicket()]
            await expect(attempt(() => get(m, NIL))).rejects.toThrow(/ticket_not_found/)
            await q('update public.support_tickets set deleted_at = now() where id = $1', [id])
            await expect(attempt(() => get(m, id))).rejects.toThrow(/ticket_not_found/)
            expect((await get(a, id)).item.id).toBe(id)
        }))
        it('DB-SUP-25 mark_read: new -> read once (read_at/read_by, one event); repeated call and non-new tickets change nothing; unknown / deleted -> ticket_not_found', () => inTx(async () => {
            const [m, { id }] = [await mkStaff(), await mkTicket()]
            expect((await markRead(m, id)).status).toBe('read')
            expect(await ticket(id)).toMatchObject({ status: 'read', read_by: m }); expect((await ticket(id)).read_at).toBeTruthy()
            await markRead(m, id)
            expect((await events(id)).filter((e) => e.action === 'read')).toEqual([{ action: 'read', from_status: 'new', to_status: 'read', note: null, actor_id: m }])
            await setStatus(m, id, 'in_progress'); await markRead(m, id)
            expect((await ticket(id)).status).toBe('in_progress')
            await expect(attempt(() => markRead(m, NIL))).rejects.toThrow(/ticket_not_found/)
            const other = await mkTicket(); await q('update public.support_tickets set deleted_at = now() where id = $1', [other.id])
            await expect(attempt(() => markRead(m, other.id))).rejects.toThrow(/ticket_not_found/)
        }))
        it('DB-SUP-26 reveal_email returns the address and logs one "view"; repeats within 1 hour are not logged again; an older view does not suppress a new one; no address = null and no log', () => inTx(async () => {
            const [m, m2] = [await mkStaff(), await mkStaff()]; const { id } = await mkTicket({ email: 'who@example.test' })
            expect(await reveal(m, id)).toBe('who@example.test'); await reveal(m, id)
            const views = async (u: string) => (await q(`select 1 from public.support_events where ticket_id = $1 and action = 'view' and actor_id = $2`, [id, u])).rowCount
            expect(await views(m)).toBe(1)
            // m2 has only a 2-hour-old "view": the first reveal logs a new one (2 rows), the repeat within the hour does not
            await q(`insert into public.support_events(ticket_id, actor_id, action, at) values ($1, $2, 'view', now() - interval '2 hours')`, [id, m2])
            await reveal(m2, id); await reveal(m2, id); expect(await views(m2)).toBe(2)
            const none = await mkTicket()
            expect(await reveal(m, none.id)).toBeNull(); expect((await events(none.id)).map((e) => e.action)).toEqual(['created'])
        }))
        it('DB-SUP-27 reveal_email: deleted ticket -> ticket_not_found for a moderator, address for an admin', () => inTx(async () => {
            const [m, a, { id }] = [await mkStaff(), await mkStaff('admin'), await mkTicket({ email: 'del@example.test' })]
            await q('update public.support_tickets set deleted_at = now() where id = $1', [id])
            await expect(attempt(() => reveal(m, id))).rejects.toThrow(/ticket_not_found/)
            expect(await reveal(a, id)).toBe('del@example.test')
        }))
    })

    describe('write RPCs', () => {
        it('DB-SUP-30 set_status: logs from/to + trimmed note (500); in_progress takes the ticket if unassigned; closing sets handled_*, reopening clears them; same status = no event', () => inTx(async () => {
            const [m, { id }] = [await mkStaff(), await mkTicket()]
            await setStatus(m, id, 'in_progress', `  ${'n'.repeat(600)}  `)
            expect(await ticket(id)).toMatchObject({ status: 'in_progress', assignee_id: m, read_by: m, handled_at: null })
            expect((await events(id)).at(-1)).toMatchObject({ action: 'status', from_status: 'new', to_status: 'in_progress', actor_id: m })
            expect((await events(id)).at(-1)!.note).toHaveLength(500)
            await setStatus(m, id, 'resolved')
            expect(await ticket(id)).toMatchObject({ status: 'resolved', handled_by: m }); expect((await ticket(id)).handled_at).toBeTruthy()
            await setStatus(m, id, 'in_progress'); expect(await ticket(id)).toMatchObject({ handled_at: null, handled_by: null })
            const before = (await events(id)).length; await setStatus(m, id, 'in_progress'); expect(await events(id)).toHaveLength(before)
        }))
        it('DB-SUP-31 set_status: an existing assignee is kept; "read" / "resolved" do not assign; unknown status -> bad_status; unknown / deleted -> ticket_not_found', () => inTx(async () => {
            const [m, m2, { id }] = [await mkStaff(), await mkStaff(), await mkTicket()]
            await setStatus(m, id, 'resolved'); expect((await ticket(id)).assignee_id).toBeNull()
            await assign(m, id, m); await setStatus(m2, id, 'acknowledged'); expect((await ticket(id)).assignee_id).toBe(m)
            await expect(attempt(() => setStatus(m, id, 'bogus'))).rejects.toThrow(/bad_status/)
            await expect(attempt(() => setStatus(m, NIL, 'read'))).rejects.toThrow(/ticket_not_found/)
            await q('update public.support_tickets set deleted_at = now() where id = $1', [id])
            await expect(attempt(() => setStatus(m, id, 'read'))).rejects.toThrow(/ticket_not_found/)
        }))
        it('DB-SUP-32 set_priority: change is logged, same value is not; unknown value -> bad_status', () => inTx(async () => {
            const [m, { id }] = [await mkStaff(), await mkTicket()]
            await setPrio(m, id, 'high'); await setPrio(m, id, 'high')
            expect((await events(id)).filter((e) => e.action === 'priority')).toEqual([{ action: 'priority', from_status: 'normal', to_status: 'high', note: null, actor_id: m }])
            await expect(attempt(() => setPrio(m, id, 'urgent'))).rejects.toThrow(/bad_status/)
        }))
        it('DB-SUP-33 assign: a moderator can take a ticket for himself and release his own, but not assign others / release others\' (42501); an admin can assign any staff member; a non-staff assignee -> bad_assignee', () => inTx(async () => {
            const [m, m2, a, u, { id }] = [await mkStaff(), await mkStaff(), await mkStaff('admin'), await mkUser('u'), await mkTicket()]
            await assign(m, id, m); expect((await ticket(id)).assignee_id).toBe(m)
            await expect(attempt(() => assign(m, id, m2))).rejects.toMatchObject(E42501)
            await expect(attempt(() => assign(m2, id, null))).rejects.toMatchObject(E42501)
            await assign(m, id, null); expect((await ticket(id)).assignee_id).toBeNull()
            await assign(a, id, m2); expect((await ticket(id)).assignee_id).toBe(m2)
            await expect(attempt(() => assign(a, id, u))).rejects.toThrow(/bad_assignee/)
            const ev = (await events(id)).filter((e) => e.action === 'assign'); expect(ev).toHaveLength(3)
            const before = ev.length; await assign(a, id, m2); expect((await events(id)).filter((e) => e.action === 'assign')).toHaveLength(before)
        }))
        it('DB-SUP-34 add_note: trimmed and cut at 1000, empty -> note_required, unknown / deleted -> ticket_not_found; the status is not touched', () => inTx(async () => {
            const [m, { id }] = [await mkStaff(), await mkTicket()]
            await note(m, id, `  ${'z'.repeat(1200)}  `)
            expect((await events(id)).at(-1)).toMatchObject({ action: 'note', actor_id: m }); expect((await events(id)).at(-1)!.note).toHaveLength(1000)
            await expect(attempt(() => note(m, id, '   '))).rejects.toThrow(/note_required/)
            await expect(attempt(() => note(m, NIL, 'x'))).rejects.toThrow(/ticket_not_found/)
            expect((await ticket(id)).status).toBe('new')
        }))
        it('DB-SUP-35 delete / restore (admin): reason >= 3 chars, soft delete + event + moderation_log, hidden from the live queue, double delete / restore of a live ticket -> ticket_not_found', () => inTx(async () => {
            const [a, m, { id }] = [await mkStaff('admin'), await mkStaff(), await mkTicket()]
            await expect(attempt(() => del(a, id, 'ab'))).rejects.toThrow(/note_required/)
            await del(a, id, 'spam wave')
            expect(await ticket(id)).toMatchObject({ deleted_by: a }); expect((await ticket(id)).deleted_at).toBeTruthy()
            expect((await events(id)).at(-1)).toMatchObject({ action: 'delete', note: 'spam wave', actor_id: a })
            expect((await one(`select count(*)::int as n from public.moderation_log where action = 'support_delete' and target_id = $1`, [id])).n).toBe(1)
            expect((await queue(m)).some((x) => x.id === id)).toBe(false); expect((await queue(a, true)).some((x) => x.id === id)).toBe(true)
            await expect(attempt(() => del(a, id, 'again'))).rejects.toThrow(/ticket_not_found/)
            await restore(a, id); expect((await ticket(id)).deleted_at).toBeNull()
            expect((await one(`select count(*)::int as n from public.moderation_log where action = 'support_restore' and target_id = $1`, [id])).n).toBe(1)
            await expect(attempt(() => restore(a, id))).rejects.toThrow(/ticket_not_found/)
        }))
        it('DB-SUP-36 staff list = live moderators + admins only; counts.new = live tickets still "new"', () => inTx(async () => {
            const [m, a, u, { id }] = [await mkStaff(), await mkStaff('admin'), await mkUser('u'), await mkTicket()]
            const staff = await rpc(m, 'select public.admin_support_staff() as r') as any[]
            const ids = staff.map((s) => s.id)
            expect(ids).toEqual(expect.arrayContaining([m, a])); expect(ids).not.toContain(u)
            expect(Object.keys(staff[0]).sort()).toEqual(['id', 'pen_name', 'role'])
            const expected = (await one(`select count(*)::int as n from public.support_tickets where deleted_at is null and status = 'new'`)).n
            expect((await rpc(m, 'select public.admin_support_counts() as r')).new).toBe(expected)
            await markRead(m, id)
            expect((await rpc(m, 'select public.admin_support_counts() as r')).new).toBe(expected - 1)
        }))
    })

    describe('tables', () => {
        it('DB-SUP-40 support_events is append-only (UPDATE / DELETE raise 42501 even for postgres)', () => inTx(async () => {
            const { id } = await mkTicket()
            await expect(attempt(() => q(`update public.support_events set note = 'x' where ticket_id = $1`, [id]))).rejects.toThrow(/append-only/)
            await expect(attempt(() => q('delete from public.support_events where ticket_id = $1', [id]))).rejects.toThrow(/append-only/)
        }))
        it('DB-SUP-41 CHECK constraints (23514): unknown kind / status / priority, bad e-mail, context > 2 KB, body 9 chars', () => inTx(async () => {
            const ins = (col: string, val: unknown) => q(
                `insert into public.support_tickets(ref, kind, subject, body, body_hash, ${col}) values ('LG-T-' || substr(md5(random()::text), 1, 6), 'bug', 'abc', '0123456789', 'h', $1)`, [val])
            await expect(attempt(() => ins('status', 'bogus'))).rejects.toMatchObject({ code: '23514' })
            await expect(attempt(() => ins('priority', 'urgent'))).rejects.toMatchObject({ code: '23514' })
            await expect(attempt(() => ins('email', 'bad'))).rejects.toMatchObject({ code: '23514' })
            await expect(attempt(() => ins('context', JSON.stringify({ a: 'x'.repeat(3000) })))).rejects.toMatchObject({ code: '23514' })
            await expect(attempt(() => q(`insert into public.support_tickets(ref, kind, subject, body, body_hash) values ('LG-T-x1', 'nope', 'abc', '0123456789', 'h')`))).rejects.toMatchObject({ code: '23514' })
            await expect(attempt(() => q(`insert into public.support_tickets(ref, kind, subject, body, body_hash) values ('LG-T-x2', 'bug', 'abc', '123456789', 'h')`))).rejects.toMatchObject({ code: '23514' })
        }))
        it('DB-SUP-42 deleting the ticket author keeps the ticket (user_id -> null, has_user false)', () => inTx(async () => {
            const [m, { id, author }] = [await mkStaff(), await mkTicket()]
            await q('delete from auth.users where id = $1', [author])
            expect((await ticket(id)).user_id).toBeNull()
            expect((await queue(m)).find((x) => x.id === id)!.has_user).toBe(false)
        }))
        // F-B8-01 (fixed in 20261129000000): the append-only trigger used to block the FK action actor_id -> null
        it('DB-SUP-43 deleting a staff account that wrote an event is possible (actor_id -> null, event kept)', () => inTx(async () => {
            const [m, { id }] = [await mkStaff(), await mkTicket()]
            await note(m, id, 'hello')
            await q('delete from auth.users where id = $1', [m])
            expect((await events(id)).at(-1)).toMatchObject({ action: 'note', actor_id: null })
        }))
    })
})
