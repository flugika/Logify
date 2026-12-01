// apps/web/src/features/support/lib/admin-actions.test.ts   P1   IT-SUPA-01..11 (plan 15.2)
import { revalidatePath } from 'next/cache'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { SUPPORT_STATUSES } from '../types'
import {
    addSupportNote, assignSupport, deleteSupport, fetchSupportDetail, markSupportRead,
    restoreSupport, revealSupportEmail, setSupportPriority, setSupportStatus,
} from './admin-actions'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, requireModerator: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: h.requireModerator }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))

let sb: SupabaseMock
const ID = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'
const ITEM = { id: ID, ref: 'LG-2611-ABCD', status: 'read' }
const args = (fn: string) => sb.ops(`rpc:${fn}`).find((o) => o[0] === 'args')?.[1] as Record<string, any>
const rpcCalled = () => (sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.length

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.requireModerator.mockReset(); h.requireModerator.mockResolvedValue(undefined)
    for (const fn of ['set_status', 'set_priority', 'assign', 'add_note', 'delete', 'restore', 'mark_read'])
        sb.on(`rpc:admin_support_${fn}`, { data: ITEM })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

const ALL: [string, () => Promise<unknown>][] = [
    ['setSupportStatus', () => setSupportStatus({ id: ID, status: 'read' })],
    ['setSupportPriority', () => setSupportPriority({ id: ID, priority: 'high' })],
    ['assignSupport', () => assignSupport({ id: ID, assignee: ID2 })],
    ['addSupportNote', () => addSupportNote({ id: ID, note: 'hello' })],
    ['deleteSupport', () => deleteSupport({ id: ID, note: 'dup' })],
    ['restoreSupport', () => restoreSupport({ id: ID })],
    ['markSupportRead', () => markSupportRead(ID)],
    ['revealSupportEmail', () => revealSupportEmail(ID)],
    ['fetchSupportDetail', () => fetchSupportDetail(ID)],
]

describe('support admin actions (IT-SUPA)', () => {
    it.each(ALL)('IT-SUPA-01 %s: non-staff -> notFound before any RPC', async (_n, call) => {
        h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
        await expect(call()).rejects.toThrow('NEXT_NOT_FOUND')
        expect(rpcCalled()).toBe(0)
    })

    describe('IT-SUPA-02 argument validation (no RPC on bad input)', () => {
        it.each([
            ['status: bad id', () => setSupportStatus({ id: 'nope', status: 'read' })],
            ['status: bad status', () => setSupportStatus({ id: ID, status: 'bogus' as never })],
            ['priority: bad id', () => setSupportPriority({ id: '1', priority: 'low' })],
            ['priority: bad value', () => setSupportPriority({ id: ID, priority: 'urgent' as never })],
            ['assign: bad id', () => assignSupport({ id: 'x', assignee: null })],
            ['assign: bad assignee', () => assignSupport({ id: ID, assignee: 'x' })],
            ['note: bad id', () => addSupportNote({ id: 'x', note: 'n' })],
            ['delete: bad id', () => deleteSupport({ id: 'x', note: 'n' })],
            ['restore: bad id', () => restoreSupport({ id: 'x' })],
            ['markRead: bad id', () => markSupportRead('x')],
        ])('%s -> not_found', async (_n, call) => {
            expect(await call()).toEqual({ ok: false, error: 'not_found' })
            expect(rpcCalled()).toBe(0)
        })
        it('assignee null (release the ticket) is valid', async () => {
            expect(await assignSupport({ id: ID, assignee: null })).toEqual({ ok: true, item: ITEM })
            expect(args('admin_support_assign')).toEqual({ p_id: ID, p_assignee: null })
        })
    })

    it('IT-SUPA-03 every status of support/types.ts and every priority is accepted (parity with the UI lists); unknown ones are not', async () => {
        for (const s of SUPPORT_STATUSES) expect((await setSupportStatus({ id: ID, status: s })).ok, s).toBe(true)
        for (const p of ['low', 'normal', 'high'] as const) expect((await setSupportPriority({ id: ID, priority: p })).ok, p).toBe(true)
        expect((await setSupportStatus({ id: ID, status: 'closed' as never })).ok).toBe(false)
    })

    it('IT-SUPA-04 notes: trimmed and cut (500 / 1000); empty status note -> null; empty addNote still reaches the RPC as ""', async () => {
        await setSupportStatus({ id: ID, status: 'resolved', note: `  ${'n'.repeat(600)}  ` })
        expect(args('admin_support_set_status').p_note).toHaveLength(500)
        await setSupportStatus({ id: ID, status: 'resolved', note: '   ' })
        expect(args('admin_support_set_status').p_note).toBeNull()
        await setSupportStatus({ id: ID, status: 'resolved' })
        expect(args('admin_support_set_status').p_note).toBeNull()
        await addSupportNote({ id: ID, note: 'x'.repeat(1200) })
        expect(args('admin_support_add_note').p_note).toHaveLength(1000)
        await addSupportNote({ id: ID, note: '' })
        expect(args('admin_support_add_note').p_note).toBe('')
        await deleteSupport({ id: ID, note: 'd'.repeat(600) })
        expect(args('admin_support_delete').p_note).toHaveLength(500)
    })

    it.each([
        [{ code: '42501', message: '' }, 'forbidden'],
        [{ message: 'ticket_not_found' }, 'not_found'],
        [{ message: 'bad_status' }, 'bad_status'],
        [{ message: 'bad_assignee' }, 'bad_assignee'],
        [{ message: 'note_required' }, 'note_required'],
        [{ message: 'boom', code: 'XX000' }, 'failed'],
        [{ message: undefined }, 'failed'],
    ])('IT-SUPA-05 RPC error %j -> %s', async (error, want) => {
        sb.reset(); sb.on('rpc:admin_support_set_priority', { error: error as never })
        expect(await setSupportPriority({ id: ID, priority: 'low' })).toEqual({ ok: false, error: want })
    })

    it('IT-SUPA-06 revalidates the admin page on success only', async () => {
        await setSupportPriority({ id: ID, priority: 'low' })
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/admin/support', 'page')
        vi.mocked(revalidatePath).mockClear()
        sb.reset(); sb.on('rpc:admin_support_set_priority', { error: { message: 'x' } })
        await setSupportPriority({ id: ID, priority: 'low' })
        expect(revalidatePath).not.toHaveBeenCalled()
        await setSupportPriority({ id: 'bad', priority: 'low' })
        expect(revalidatePath).not.toHaveBeenCalled()
    })

    it('IT-SUPA-07 revealSupportEmail: guard first, string/null result, error code, bad id', async () => {
        sb.on('rpc:admin_support_reveal_email', { data: 'a@example.test' })
        expect(await revealSupportEmail(ID)).toEqual({ ok: true, email: 'a@example.test' })
        sb.reset(); sb.on('rpc:admin_support_reveal_email', { data: null })
        expect(await revealSupportEmail(ID)).toEqual({ ok: true, email: null })
        sb.reset(); sb.on('rpc:admin_support_reveal_email', { error: { message: 'x', code: '42501' } })
        expect(await revealSupportEmail(ID)).toEqual({ ok: false, error: 'forbidden' })
        expect(await revealSupportEmail('bad')).toEqual({ ok: false, error: 'not_found' })
        expect(h.requireModerator).toHaveBeenCalledTimes(4)
    })

    it('IT-SUPA-08 fetchSupportDetail only reads (admin_support_get); never a write RPC', async () => {
        sb.on('rpc:admin_support_get', { data: { item: ITEM, body: 'b' } })
        expect(await fetchSupportDetail(ID)).toEqual({ ok: true, data: { item: ITEM, body: 'b' } })
        expect((sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(['admin_support_get'])
        expect(revalidatePath).not.toHaveBeenCalled()
    })

    it('IT-SUPA-09 moderator (not admin) deleting / restoring: DB 42501 -> forbidden', async () => {
        sb.reset()
        sb.on('rpc:admin_support_delete', { error: { message: 'admin only', code: '42501' } })
        sb.on('rpc:admin_support_restore', { error: { message: 'admin only', code: '42501' } })
        expect(await deleteSupport({ id: ID, note: 'x' })).toEqual({ ok: false, error: 'forbidden' })
        expect(await restoreSupport({ id: ID })).toEqual({ ok: false, error: 'forbidden' })
    })

    // F-NEW-34
    it.fails('IT-SUPA-10 an RPC that returns no row is not reported as ok:true with item:null', async () => {
        sb.reset(); sb.on('rpc:admin_support_set_priority', { data: null })
        expect((await setSupportPriority({ id: ID, priority: 'low' })).ok).toBe(false)
    })
    it.fails('IT-SUPA-11 non-staff gets notFound even for a malformed id (same answer as for a well-formed one)', async () => {
        h.requireModerator.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
        await expect(setSupportStatus({ id: 'not-a-uuid', status: 'read' })).rejects.toThrow('NEXT_NOT_FOUND')
    })
})
