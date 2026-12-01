// apps/web/src/features/notifications/lib/queries.test.ts   P1   IT-NOTIF-Q01..09
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import { getStaffCounts, getUnreadCount, listNotifications } from './queries'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, create: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => h.create() }))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('./registry', () => ({ toItems: (rows: any[]) => rows.map((r) => ({ ...r, mapped: true })) }))

let sb: SupabaseMock
const args = (fn: string) => sb.ops(`rpc:${fn}`).find((o) => o[0] === 'args')?.[1]
beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.create.mockReset(); h.create.mockImplementation(async () => sb.client)
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('listNotifications', () => {
    it('IT-NOTIF-Q01 defaults: 20, no cursor, all; options are forwarded', async () => {
        await listNotifications()
        expect(args('notif_list')).toEqual({ p_limit: 20, p_before: null, p_unread: false })
        await listNotifications({ limit: 5, before: 'c', unreadOnly: true })
        expect(args('notif_list')).toEqual({ p_limit: 5, p_before: 'c', p_unread: true })
    })
    it('IT-NOTIF-Q02 maps items through the registry; unread / has_more come from the payload', async () => {
        sb.on('rpc:notif_list', { data: { items: [{ id: 'n1' }], unread: 4, has_more: 1 } })
        expect(await listNotifications()).toEqual({ items: [{ id: 'n1', mapped: true }], unread: 4, hasMore: true })
    })
    it('IT-NOTIF-Q03 missing pieces get safe defaults; error or null -> empty page', async () => {
        sb.on('rpc:notif_list', { data: {} })
        expect(await listNotifications()).toEqual({ items: [], unread: 0, hasMore: false })
        sb.reset(); expect(await listNotifications()).toEqual({ items: [], unread: 0, hasMore: false })
        sb.on('rpc:notif_list', { error: { message: 'x' } })
        expect(await listNotifications()).toEqual({ items: [], unread: 0, hasMore: false })
    })
    // F-B6-06: an RPC failure looks exactly like "no notifications" and nothing is logged
    it.fails('IT-NOTIF-Q04 an RPC error is logged', async () => {
        sb.on('rpc:notif_list', { error: { message: 'boom' } })
        await listNotifications()
        expect(console.error).toHaveBeenCalled()
    })
})

describe('getUnreadCount / getStaffCounts', () => {
    it('IT-NOTIF-Q05 returns the number; anything else -> 0; a throw never breaks the page', async () => {
        sb.on('rpc:notif_unread_count', { data: 7 }); expect(await getUnreadCount()).toBe(7)
        sb.reset(); sb.on('rpc:notif_unread_count', { data: '7' }); expect(await getUnreadCount()).toBe(0)
        sb.reset(); expect(await getUnreadCount()).toBe(0)
        h.create.mockRejectedValue(new Error('no cookies')); expect(await getUnreadCount()).toBe(0)
    })
    it.fails('IT-NOTIF-Q06 NaN from the RPC is not passed to the badge', async () => {
        sb.on('rpc:notif_unread_count', { data: Number.NaN })
        expect(Number.isFinite(await getUnreadCount())).toBe(true)
    })
    it('IT-NOTIF-Q07 getStaffCounts: object as-is; null / throw -> {}', async () => {
        sb.on('rpc:staff_queue_counts', { data: { reports: 2, support: 1 } })
        expect(await getStaffCounts()).toEqual({ reports: 2, support: 1 })
        sb.reset(); expect(await getStaffCounts()).toEqual({})
        h.create.mockRejectedValue(new Error('x')); expect(await getStaffCounts()).toEqual({})
    })
    it('IT-NOTIF-Q08 non-staff: the DB answers with an empty object / error -> {} (UI shows no staff bar)', async () => {
        sb.on('rpc:staff_queue_counts', { error: { message: 'forbidden', code: '42501' } })
        expect(await getStaffCounts()).toEqual({})
    })
})
