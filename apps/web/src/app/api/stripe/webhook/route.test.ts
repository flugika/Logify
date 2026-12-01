import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import Stripe from 'stripe'
import { getStripe } from '@/features/subscription/lib/stripe'
import { handleStripeEvent } from '@/features/subscription/lib/webhook'
import * as route from './route'

vi.mock('@/features/subscription/lib/stripe', () => ({ getStripe: vi.fn() }))
vi.mock('@/features/subscription/lib/webhook', () => ({ handleStripeEvent: vi.fn() }))

// Real SDK: signature checks are the behaviour under test. No network call is made.
const stripe = new Stripe('sk_test_dummy')
const SECRET = 'whsec_test_secret'
// Odd spacing and Thai text: re-serialising this body would break the signature.
const BODY = '{ "id":"evt_1",   "type":"customer.subscription.updated",\n "data":{"object":{"id":"sub_1","note":"ทดสอบ ✨"}} }'

const sign = (payload = BODY, over: { secret?: string; timestamp?: number } = {}) =>
    stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET, ...over })
const post = (body: string, signature: string | null) =>
    route.POST(new Request('http://test/api/stripe/webhook', {
        method: 'POST', body, headers: signature ? { 'stripe-signature': signature } : {},
    }))

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-25T12:00:00+07:00'))
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SECRET)
    vi.mocked(getStripe).mockReset().mockReturnValue(stripe)
    vi.mocked(handleStripeEvent).mockReset().mockResolvedValue()
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
})

const rejected = async (res: Response) => {
    expect(res.status).toBe(400)
    expect(handleStripeEvent).not.toHaveBeenCalled()
}

describe('POST /api/stripe/webhook', () => {
    it('IT-HOOK-01 rejects a request without a signature', async () => {
        await rejected(await post(BODY, null))
    })

    it('IT-HOOK-01b rejects every request when the webhook secret is not configured', async () => {
        vi.stubEnv('STRIPE_WEBHOOK_SECRET', '')
        await rejected(await post(BODY, sign()))
    })

    it('IT-HOOK-02 rejects a signature made with another secret', async () => {
        await rejected(await post(BODY, sign(BODY, { secret: 'whsec_wrong' })))
    })

    it('IT-HOOK-02b rejects a body changed by one character', async () => {
        await rejected(await post(BODY.replace('sub_1', 'sub_2'), sign()))
    })

    it('IT-HOOK-02c rejects a timestamp older than the 300 second tolerance', async () => {
        await rejected(await post(BODY, sign(BODY, { timestamp: Date.now() / 1000 - 301 })))
    })

    it.each(['garbage', 't=1,v1=abc'])('IT-HOOK-02d rejects the malformed signature %s', async (sig) => {
        await rejected(await post(BODY, sig))
    })

    it('IT-HOOK-03 verifies the raw body and hands the parsed event on', async () => {
        const res = await post(BODY, sign())
        expect(res.status).toBe(200)
        expect(handleStripeEvent).toHaveBeenCalledWith(stripe, JSON.parse(BODY))
    })

    it('IT-HOOK-14 answers 500 without leaking the error when processing fails', async () => {
        vi.mocked(handleStripeEvent).mockRejectedValue(new Error('relation billing_secret does not exist'))
        const res = await post(BODY, sign())
        expect(res.status).toBe(500)
        await expect(res.text()).resolves.toBe('processing error')
    })

    it('IT-HOOK-27 rejects without processing when the Stripe client cannot be created', async () => {
        vi.mocked(getStripe).mockImplementation(() => { throw new Error('missing STRIPE_SECRET_KEY') })
        await rejected(await post(BODY, sign()))
    })

    it('IT-HOOK-17 exports POST as its only HTTP method, so Next answers 405 to others', () => {
        const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].filter((m) => m in route)
        expect(methods).toEqual(['POST'])
    })

    it('IT-HOOK-28 runs on the Node runtime and is never cached', () => {
        expect(route.runtime).toBe('nodejs')
        expect(route.dynamic).toBe('force-dynamic')
    })
})
