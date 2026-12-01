/** ช่องว่างจาก audit route.test.ts (v1.7) — merge เข้า route.test.ts ได้ (helper เหมือนกัน) */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import Stripe from 'stripe'
import { getStripe } from '@/features/subscription/lib/stripe'
import { handleStripeEvent } from '@/features/subscription/lib/webhook'
import * as route from './route'

vi.mock('@/features/subscription/lib/stripe', () => ({ getStripe: vi.fn() }))
vi.mock('@/features/subscription/lib/webhook', () => ({ handleStripeEvent: vi.fn() }))

const stripe = new Stripe('sk_test_dummy')
const SECRET = 'whsec_test_secret'
const BODY = '{ "id":"evt_1",   "type":"customer.subscription.updated",\n "data":{"object":{"id":"sub_1","note":"ทดสอบ ✨"}} }'
const sign = (payload = BODY) => stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET })
const post = (body: string, signature: string | null) =>
    route.POST(new Request('http://test/api/stripe/webhook', {
        method: 'POST', body, headers: signature === null ? {} : { 'stripe-signature': signature },
    }))

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00+07:00'))
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SECRET)
    vi.mocked(getStripe).mockReset().mockReturnValue(stripe)
    vi.mocked(handleStripeEvent).mockReset().mockResolvedValue()
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe('POST /api/stripe/webhook — additional cases', () => {
    it('IT-HOOK-01c rejects an empty signature header', async () => {
        expect((await post(BODY, '')).status).toBe(400)
        expect(handleStripeEvent).not.toHaveBeenCalled()
    })

    it('IT-HOOK-02e accepts when one of several v1 signatures is valid (secret rotation)', async () => {
        const [t, v1] = sign().split(',')
        const res = await post(BODY, `${t},v1=${'0'.repeat(64)},${v1}`)
        expect(res.status).toBe(200)
        expect(handleStripeEvent).toHaveBeenCalledTimes(1)
    })

    it('IT-HOOK-02f rejects a correctly signed body that is not JSON', async () => {
        const junk = 'not json ✨'
        expect((await post(junk, sign(junk))).status).toBe(400)
        expect(handleStripeEvent).not.toHaveBeenCalled()
    })

    it('IT-HOOK-03b answers 200 with an empty body and processes the event once', async () => {
        const res = await post(BODY, sign())
        expect(res.status).toBe(200)
        await expect(res.text()).resolves.toBe('')
        expect(handleStripeEvent).toHaveBeenCalledTimes(1)
    })

    it('IT-HOOK-14e logs the event type and id when processing fails, without echoing the error to Stripe', async () => {
        vi.mocked(handleStripeEvent).mockRejectedValue(new Error('boom'))
        const res = await post(BODY, sign())
        expect(console.error).toHaveBeenCalledWith('[stripe webhook]', 'customer.subscription.updated', 'evt_1', expect.any(Error))
        await expect(res.text()).resolves.not.toContain('boom')
    })

    // F-NEW-39: ตั้ง STRIPE_SECRET_KEY ผิด/หาย → ตอบ 400 "invalid signature" โดยไม่มี log เลย (ล่มเงียบ)
    it.fails('IT-HOOK-27c logs a configuration failure instead of hiding it as a bad signature', async () => {
        vi.mocked(getStripe).mockImplementation(() => { throw new Error('missing STRIPE_SECRET_KEY') })
        await post(BODY, sign())
        expect(console.error).toHaveBeenCalled()
    })
})