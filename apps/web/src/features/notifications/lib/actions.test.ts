// apps/web/src/features/notifications/lib/actions.test.ts   P1   IT-NOTIF-A01..14
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'
import {
    fetchNotifications, fetchStaffCounts, getNotificationPrefs, markAllNotificationsRead, markNotificationsRead,
    removePushSubscription, savePushSubscription, setNotificationPref,
} from './actions'

/* eslint-disable @typescript-eslint/no-explicit-any */
const h = vi.hoisted(() => ({ sb: null as any, user: vi.fn(), list: vi.fn(), counts: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => h.sb.client }))
vi.mock('@/lib/auth/session', () => ({ getAuthUser: h.user }))
vi.mock('./queries', () => ({ listNotifications: h.list, getStaffCounts: h.counts }))

let sb: SupabaseMock
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222'
const args = (fn: string) => sb.ops(`rpc:${fn}`).find((o) => o[0] === 'args')?.[1] as Record<string, any>
const rpcNames = () => (sb.client.rpc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
const PAGE = { items: [{ id: 'n1' }], unread: 2, hasMore: false }

beforeEach(() => {
    sb = createSupabaseMock(); h.sb = sb
    h.user.mockReset(); h.user.mockResolvedValue({ id: 'u1' })
    h.list.mockReset(); h.list.mockResolvedValue(PAGE)
    h.counts.mockReset(); h.counts.mockResolvedValue({ reports: 3 })
})

describe('fetchNotifications', () => {
    it('IT-NOTIF-A01 signed out -> empty page without querying', async () => {
        h.user.mockResolvedValue(null)
        expect(await fetchNotifications()).toEqual({ items: [], unread: 0, hasMore: false })
        expect(h.list).not.toHaveBeenCalled()
    })
    it('IT-NOTIF-A02 defaults to 20; caps at 50; passes cursor and unreadOnly', async () => {
        expect(await fetchNotifications()).toBe(PAGE)
        expect(h.list).toHaveBeenLastCalledWith({ limit: 20, before: undefined, unreadOnly: undefined })
        await fetchNotifications({ limit: 999, before: 'c', unreadOnly: true })
        expect(h.list).toHaveBeenLastCalledWith({ limit: 50, before: 'c', unreadOnly: true })
    })
    for (const bad of [0, -5, Number.NaN]) {
        // F-B6-03: only the upper bound is clamped
        it.fails(`IT-NOTIF-A03 limit ${bad} is raised to at least 1`, async () => {
            await fetchNotifications({ limit: bad })
            expect(h.list.mock.calls[0][0].limit).toBeGreaterThanOrEqual(1)
        })
    }
})

describe('mark read', () => {
    it('IT-NOTIF-A04 only UUIDs are sent, max 100; nothing valid -> no RPC at all', async () => {
        await markNotificationsRead(['x', '', U1, 'DROP', U2.toUpperCase()])
        expect(args('notif_mark_read')).toEqual({ p_ids: [U1, U2.toUpperCase()] })
        await markNotificationsRead(Array.from({ length: 150 }, () => U1))
        expect(args('notif_mark_read').p_ids).toHaveLength(100)
        const before = rpcNames().length
        await markNotificationsRead(['nope']); await markNotificationsRead([])
        expect(rpcNames()).toHaveLength(before)
    })
    it.fails('IT-NOTIF-A05 a non-array argument from a forged client call does not throw', async () => {
        await expect(markNotificationsRead(null as never)).resolves.toBeUndefined()
    })
    it('IT-NOTIF-A06 markAll calls notif_mark_all_read without arguments', async () => {
        await markAllNotificationsRead()
        expect(sb.client.rpc).toHaveBeenCalledWith('notif_mark_all_read')
    })
})

describe('staff counts / prefs', () => {
    it('IT-NOTIF-A07 fetchStaffCounts only forwards (the DB decides what a role sees)', async () => {
        expect(await fetchStaffCounts()).toEqual({ reports: 3 })
    })
    it('IT-NOTIF-A08 getNotificationPrefs: rows, null -> [], error -> []', async () => {
        sb.on('rpc:notif_prefs_get', { data: [{ type: 'a', in_app: true, push: false }] })
        expect(await getNotificationPrefs()).toEqual([{ type: 'a', in_app: true, push: false }])
        sb.reset(); expect(await getNotificationPrefs()).toEqual([])
        sb.on('rpc:notif_prefs_get', { error: { message: 'x' } })
        expect(await getNotificationPrefs()).toEqual([])
    })
    it('IT-NOTIF-A09 setNotificationPref returns true / false from the RPC error and sends both flags', async () => {
        expect(await setNotificationPref('follow', true, false)).toBe(true)
        expect(args('notif_pref_set')).toEqual({ p_type: 'follow', p_in_app: true, p_push: false })
        sb.on('rpc:notif_pref_set', { error: { message: 'unknown type' } })
        expect(await setNotificationPref('x', true, true)).toBe(false)
    })
})

describe('push subscription', () => {
    const sub = (o: Record<string, unknown> = {}) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'k', auth: 'a', ...o })
    it('IT-NOTIF-A10 save maps the fields; ua defaults to null; returns true/false', async () => {
        expect(await savePushSubscription(sub())).toBe(true)
        expect(args('push_subscribe')).toEqual({ p_endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p_p256dh: 'k', p_auth: 'a', p_ua: null })
        await savePushSubscription(sub({ ua: 'UA' })); expect(args('push_subscribe').p_ua).toBe('UA')
        sb.on('rpc:push_subscribe', { error: { message: 'x' } })
        expect(await savePushSubscription(sub())).toBe(false)
    })
    it('IT-NOTIF-A11 remove forwards the endpoint', async () => {
        await removePushSubscription('https://x/y')
        expect(args('push_unsubscribe')).toEqual({ p_endpoint: 'https://x/y' })
    })
    // F-B6-04 (verify in DB-NOTIF: does push_subscribe validate?). The cron job POSTs to whatever endpoint is stored, from our server.
    for (const endpoint of ['http://169.254.169.254/latest/meta-data', 'https://localhost:3000/x', 'ftp://example.com/x', 'javascript:alert(1)', `https://x.example/${'a'.repeat(5000)}`]) {
        it(`IT-NOTIF-A12 endpoint ${endpoint.slice(0, 40)} is refused before the RPC (SSRF / junk guard)`, async () => {
            expect(await savePushSubscription(sub({ endpoint }))).toBe(false)
            expect(rpcNames()).not.toContain('push_subscribe')
        })
    }
})
