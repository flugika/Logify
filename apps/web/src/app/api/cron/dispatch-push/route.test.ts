import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { serviceClient } from '@/features/subscription/lib/service-client'
import { sendPush } from '@/features/notifications/lib/push'
import { createSupabaseMock, type SupabaseMock } from '../../../../../tests/mocks/supabase'
import { GET, POST } from './route'

vi.mock('@/features/subscription/lib/service-client', () => ({ serviceClient: vi.fn() }))
vi.mock('@/features/notifications/lib/push', () => ({ sendPush: vi.fn() }))
vi.mock('@/features/notifications/lib/registry', () => ({
    NOTIF_REGISTRY: { like: { priority: 'low' }, sub_past_due: { priority: 'high' } },
    hrefFor: (item: { type: string }, l: string) => `/${l}/x/${item.type}`,
}))
vi.mock('@/lib/i18n/notifications/notifications', () => ({
    describe: (l: string, i: { type: string }) => `${l}:${i.type}`,
}))
vi.mock('@/lib/i18n/t', () => ({
    getT: (l: string) => ({
        noti: {
            title: `title-${l}`,
            staff: { pushTitle: `staff-${l}`, pushBody: (k: string, n: number) => `${k} ${n}`, kinds: { reports_open: 'reports' } },
        },
    }),
}))

const SECRET = 'cron-test-secret'
const request = (authorization?: string, method = 'GET') =>
    new Request('http://test/api/cron/dispatch-push', { method, headers: authorization ? { authorization } : {} })
const call = () => GET(request(`Bearer ${SECRET}`))
const note = (over: Record<string, unknown> = {}) => ({
    id: 'abcdefgh-1234', recipient_id: 'u1', type: 'like', count: 1, payload: {}, target_id: null, actor_name: 'เอ', ...over,
})
const device = (user_id: string, n = 1) => ({ user_id, endpoint: `https://push.test/${user_id}/${n}`, p256dh: 'p', auth: 'a' })

let sb: SupabaseMock
const claim = (...rows: unknown[]) => sb.on('rpc:notif_push_claim', { data: rows })
const devices = (...rows: unknown[]) => sb.on('from:push_subscriptions', { data: rows }).on('from:push_subscriptions', { error: null })
const sentTo = () => vi.mocked(sendPush).mock.calls.map((c) => (c[0] as { endpoint: string }).endpoint)

beforeEach(() => {
    vi.stubEnv('CRON_SECRET', SECRET)
    sb = createSupabaseMock()
    vi.mocked(serviceClient).mockReset().mockReturnValue(sb.client as never)
    vi.mocked(sendPush).mockReset().mockResolvedValue('ok' as never)
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('cron/dispatch-push authorisation', () => {
    it.each([undefined, '', SECRET, 'Bearer wrong', `bearer ${SECRET}`, `Bearer ${SECRET}x`])(
        'IT-PUSH-01 refuses the authorization header %j', async (header) => {
            const res = await GET(request(header))
            expect(res.status).toBe(403)
            expect(serviceClient).not.toHaveBeenCalled()
        })

    it.each(['Bearer ', 'Bearer undefined'])('IT-PUSH-02 refuses %j when no secret is configured', async (header) => {
        vi.stubEnv('CRON_SECRET', '')
        expect((await GET(request(header))).status).toBe(403)
        expect(serviceClient).not.toHaveBeenCalled()
    })

    it('IT-PUSH-03 protects POST with the same check', async () => {
        expect((await POST(request(undefined, 'POST'))).status).toBe(403)
        expect((await POST(request(`Bearer ${SECRET}`, 'POST'))).status).toBe(200)
    })
})

describe('cron/dispatch-push delivery', () => {
    it('IT-PUSH-04 claims at most 200 rows and does nothing more when idle', async () => {
        const res = await call()
        await expect(res.json()).resolves.toEqual({ sent: 0 })
        expect(sb.ops('rpc:notif_push_claim')).toContainEqual(['args', { p_limit: 200 }])
        expect(sb.client.from).not.toHaveBeenCalled()
    })

    it('IT-PUSH-05 sends to every device in the user locale', async () => {
        claim(note())
        devices(device('u1', 1), device('u1', 2))
        sb.on('from:user_settings', { data: [{ user_id: 'u1', locale: 'en' }] })
        await expect((await call()).json()).resolves.toEqual({ sent: 2, dropped: 0 })
        expect(vi.mocked(sendPush).mock.calls[0]!.slice(1)).toEqual(
            [{ title: 'title-en', body: 'en:like', url: '/en/x/like', tag: 'n-like-abcdefgh' }, false])
    })

    it.each([[[]], [[{ user_id: 'u1', locale: 'fr' }]]])('IT-PUSH-06 falls back to Thai for settings %j', async (settings) => {
        claim(note())
        devices(device('u1'))
        sb.on('from:user_settings', { data: settings })
        await call()
        expect(vi.mocked(sendPush).mock.calls[0]![1]).toMatchObject({ title: 'title-th' })
    })

    it('IT-PUSH-07 marks high priority notifications as urgent', async () => {
        claim(note({ type: 'sub_past_due' }))
        devices(device('u1'))
        await call()
        expect(vi.mocked(sendPush).mock.calls[0]![2]).toBe(true)
    })

    it('IT-PUSH-08 skips users who turned that type off', async () => {
        claim(note(), note({ recipient_id: 'u2' }))
        devices(device('u1'), device('u2'))
        sb.on('from:notification_prefs', { data: [{ user_id: 'u1', type: 'like' }] })
        await call()
        expect(sentTo()).toEqual(['https://push.test/u2/1'])
        expect(sb.ops('from:notification_prefs')).toContainEqual(['eq', 'push', false])
    })

    it('IT-PUSH-09 skips an unregistered type', async () => {
        claim(note({ type: 'unknown_type' }))
        await expect((await call()).json()).resolves.toEqual({ sent: 0 })
        expect(sendPush).not.toHaveBeenCalled()
    })

    it('IT-PUSH-10 deletes only subscriptions reported gone', async () => {
        claim(note())
        devices(device('u1', 1), device('u1', 2), device('u1', 3))
        vi.mocked(sendPush)
            .mockResolvedValueOnce('gone' as never)
            .mockResolvedValueOnce('error' as never)
            .mockResolvedValueOnce('ok' as never)
        await expect((await call()).json()).resolves.toEqual({ sent: 1, dropped: 1 })
        expect(sb.ops('from:push_subscriptions')).toEqual([['delete'], ['in', 'endpoint', ['https://push.test/u1/1']]])
    })

    it('IT-PUSH-11 keeps sending when one device throws', async () => {
        claim(note())
        devices(device('u1', 1), device('u1', 2))
        vi.mocked(sendPush).mockRejectedValueOnce(new Error('boom'))
        await expect((await call()).json()).resolves.toEqual({ sent: 1, dropped: 0 })
    })

    it('IT-PUSH-12 sends no more than 20 pushes at a time', async () => {
        claim(note())
        devices(...Array.from({ length: 45 }, (_, i) => device('u1', i)))
        let active = 0
        let peak = 0
        vi.mocked(sendPush).mockImplementation((async () => {
            peak = Math.max(peak, ++active)
            await Promise.resolve()
            active--
            return 'ok'
        }) as never)
        await expect((await call()).json()).resolves.toMatchObject({ sent: 45 })
        expect(peak).toBe(20)
    })

    it.each([
        ['moderator', ['moderator', 'admin']],
        ['admin', ['admin']],
    ])('IT-PUSH-13 sends a %s queue alert to the right roles', async (audience, roles) => {
        sb.on('rpc:staff_push_collect', { data: [{ kind: 'reports_open', count: 3, new: 1, audience }] })
        sb.on('from:users', { data: [{ id: 's1' }] })
        devices(device('s1'))
        await call()
        expect(sb.ops('from:users')).toEqual(expect.arrayContaining([['in', 'role', roles], ['is', 'deleted_at', null]]))
        expect(vi.mocked(sendPush).mock.calls[0]![1]).toEqual(
            { title: 'staff-th', body: 'reports 3', url: '/th/admin', tag: 'q-reports_open' })
    })
})

// GAP F-11 ปิดแล้ว: error จาก Supabase ต้องไม่ถูกเมิน
describe('cron/dispatch-push database errors', () => {
    it('IT-PUSH-14 answers 5xx when claiming fails', async () => {
        sb.on('rpc:notif_push_claim', { error: { message: 'boom' } })
        expect((await call()).status).toBeGreaterThanOrEqual(500)
        expect(sendPush).not.toHaveBeenCalled()
    })
    it('IT-PUSH-15 sends nothing when preferences cannot be read', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
        claim(note())
        devices(device('u1'))
        sb.on('from:notification_prefs', { error: { message: 'boom' } })
        const res = await call()
        expect(res.status).toBe(500)
        expect(sb.ops('from:notification_prefs')).toContainEqual(['eq', 'push', false])
        expect(sendPush).not.toHaveBeenCalled()
        expect(spy).toHaveBeenCalledWith(
            expect.stringContaining('cannot read subscriptions/preferences'),
            'boom',
            'lost=1',
        )
    })
    it('IT-PUSH-16 reading subscriptions fails -> 5xx, nothing sent', async () => {
        claim(note())
        sb.on('from:push_subscriptions', { error: { message: 'boom' } })
        const res = await call()
        expect(res.status).toBeGreaterThanOrEqual(500)
        await expect(res.json()).resolves.toMatchObject({ sent: 0 })
        expect(sendPush).not.toHaveBeenCalled()
    })
    it('IT-PUSH-17 staff collect fails -> user pushes still go out', async () => {
        sb.on('rpc:staff_push_collect', { error: { message: 'boom' } })
        claim(note())
        devices(device('u1'))
        await expect((await call()).json()).resolves.toMatchObject({ sent: 1 })
        expect(sentTo()).toEqual(['https://push.test/u1/1'])
        expect(sb.client.from).not.toHaveBeenCalledWith('users')
    })
    it('IT-PUSH-18 locale read fails -> falls back to Thai', async () => {
        claim(note())
        devices(device('u1'))
        sb.on('from:user_settings', { error: { message: 'boom' } })
        await call()
        expect(vi.mocked(sendPush).mock.calls[0]![1]).toMatchObject({ title: 'title-th' })
    })
})
