// apps/web/src/features/notifications/lib/push.test.ts   P1   IT-PUSH-01..08
// push.ts keeps `ready` in module state, so each test re-imports it after vi.resetModules().
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ set: vi.fn(), send: vi.fn() }))
vi.mock('web-push', () => ({ default: { setVapidDetails: h.set, sendNotification: h.send } }))

const KEYS = ['NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const
const saved: Record<string, string | undefined> = {}
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/e1', p256dh: 'P', auth: 'A' }
const MSG = { title: 'T', body: 'B', url: '/x', tag: 'g' }
const load = async () => (await import('./push')).sendPush

beforeEach(() => {
    vi.resetModules(); h.set.mockReset(); h.send.mockReset(); h.send.mockResolvedValue({ statusCode: 201 })
    for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k] }
})
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k] } })
const withKeys = () => { process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub'; process.env.VAPID_PRIVATE_KEY = 'priv' }

describe('sendPush', () => {
    it('IT-PUSH-01 no VAPID keys (either one missing) -> fail, nothing sent', async () => {
        const sendPush = await load()
        expect(await sendPush(SUB, MSG)).toBe('fail')
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub'
        expect(await sendPush(SUB, MSG)).toBe('fail')
        expect(h.send).not.toHaveBeenCalled(); expect(h.set).not.toHaveBeenCalled()
    })
    it('IT-PUSH-02 keys appearing later are picked up (a failed init is not remembered)', async () => {
        const sendPush = await load()
        expect(await sendPush(SUB, MSG)).toBe('fail')
        withKeys(); expect(await sendPush(SUB, MSG)).toBe('ok')
    })
    it('IT-PUSH-03 VAPID is configured once per process; subject defaults to a mailto, env overrides it', async () => {
        withKeys(); const sendPush = await load()
        await sendPush(SUB, MSG); await sendPush(SUB, MSG)
        expect(h.set).toHaveBeenCalledTimes(1)
        expect(h.set).toHaveBeenCalledWith('mailto:admin@example.com', 'pub', 'priv')
        vi.resetModules(); h.set.mockReset(); process.env.VAPID_SUBJECT = 'mailto:ops@logify.example'
        await (await load())(SUB, MSG)
        expect(h.set).toHaveBeenCalledWith('mailto:ops@logify.example', 'pub', 'priv')
    })
    it('IT-PUSH-04 request shape: endpoint + keys, JSON body, 24 h TTL, urgency by flag', async () => {
        withKeys(); const sendPush = await load()
        expect(await sendPush(SUB, MSG)).toBe('ok')
        expect(h.send).toHaveBeenCalledWith({ endpoint: SUB.endpoint, keys: { p256dh: 'P', auth: 'A' } }, JSON.stringify(MSG), { TTL: 86400, urgency: 'normal' })
        await sendPush(SUB, MSG, true)
        expect(h.send.mock.calls[1][2]).toEqual({ TTL: 86400, urgency: 'high' })
    })
    it.each([[404, 'gone'], [410, 'gone'], [401, 'gone'], [403, 'gone'], [400, 'fail'], [413, 'fail'], [429, 'fail'], [500, 'fail'], [undefined, 'fail']])(
        'IT-PUSH-05 status %s -> %s (404/410 = endpoint dead; 401/403 = subscription bound to an old VAPID key)', async (statusCode, want) => {
            withKeys(); h.send.mockRejectedValue(Object.assign(new Error('x'), { statusCode }))
            expect(await (await load())(SUB, MSG)).toBe(want)
        })
    it('IT-PUSH-06 a network error (no statusCode) is retryable, not "gone"', async () => {
        withKeys(); h.send.mockRejectedValue(new Error('ECONNRESET'))
        expect(await (await load())(SUB, MSG)).toBe('fail')
    })
    // F-B6-05: init() runs outside the try block
    it('IT-PUSH-07 a malformed VAPID key (setVapidDetails throws) gives "fail", not an exception in the cron loop', async () => {
        withKeys(); h.set.mockImplementation(() => { throw new Error('Vapid public key must be URL safe Base64') })
        await expect((await load())(SUB, MSG)).resolves.toBe('fail')
    })
    it('IT-PUSH-08 a failing endpoint does not affect the next call (no shared failure state)', async () => {
        withKeys(); const sendPush = await load()
        h.send.mockRejectedValueOnce(Object.assign(new Error('x'), { statusCode: 410 }))
        expect(await sendPush(SUB, MSG)).toBe('gone'); expect(await sendPush(SUB, MSG)).toBe('ok')
    })
    it('IT-PUSH-09 an endpoint that is not a push service is "gone" and never contacted (SSRF guard)', async () => {
        withKeys(); const sendPush = await load()
        expect(await sendPush({ ...SUB, endpoint: 'https://169.254.169.254/latest/meta-data' }, MSG)).toBe('gone')
        expect(h.send).not.toHaveBeenCalled()
    })
})