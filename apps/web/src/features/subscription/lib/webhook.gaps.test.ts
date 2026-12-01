/**
 * ช่องว่างที่พบจากการ audit webhook.test.ts (v1.7) — ID ต่อจากชุดเดิม (IT-HOOK-29..)
 * helper ซ้ำกับ webhook.test.ts โดยตั้งใจ เพื่อให้ไฟล์นี้รันเดี่ยวได้ ตอน merge ให้ย้ายเข้า webhook.test.ts
 * it.fails = โค้ดปัจจุบันผิดตามกติกาข้อ 1 ของแผน (เมื่อแก้โค้ดแล้วให้เปลี่ยนเป็น it)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type Stripe from 'stripe'
import { handleStripeEvent } from './webhook'
import { serviceClient } from './service-client'
import { userIdForCustomer } from './customer'
import { PLAN_KEY, PROMPTPAY_MONTHS } from './options'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'

vi.mock('./service-client', () => ({ serviceClient: vi.fn() }))
vi.mock('./customer', () => ({ userIdForCustomer: vi.fn() }))

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const START = Date.UTC(2026, 10, 25) / 1000
const END = Date.UTC(2026, 11, 25) / 1000
const DAY = 86_400
const OPTION = Object.keys(PROMPTPAY_MONTHS)[0]!

const makeSub = (over: Record<string, unknown> = {}) => ({
    id: 'sub_1', status: 'active', customer: 'cus_1', metadata: { user_id: USER },
    start_date: START, cancel_at_period_end: false,
    items: { data: [{ current_period_start: START, current_period_end: END }] },
    ...over,
})
const makeSession = (over: Record<string, unknown> = {}) => ({
    id: 'cs_1', client_reference_id: USER, mode: 'payment', payment_status: 'paid',
    metadata: { kind: 'promptpay', option: OPTION }, amount_total: 9900, currency: 'thb',
    ...over,
})
const stripe = {
    subscriptions: { retrieve: vi.fn() },
    checkout: { sessions: { list: vi.fn() } },
    charges: { retrieve: vi.fn() },
}
const send = (type: string, object: unknown) =>
    handleStripeEvent(stripe as unknown as Stripe, { id: 'evt_1', type, data: { object } } as unknown as Stripe.Event)

let sb: SupabaseMock
const rpcCall = () => {
    expect(sb.client.rpc).toHaveBeenCalledTimes(1)
    return sb.client.rpc.mock.calls[0]!
}
const noWrite = () => expect(sb.client.rpc).not.toHaveBeenCalled()

beforeEach(() => {
    sb = createSupabaseMock()
    vi.mocked(serviceClient).mockReset().mockReturnValue(sb.client as never)
    vi.mocked(userIdForCustomer).mockReset().mockResolvedValue(null)
    stripe.subscriptions.retrieve.mockReset().mockResolvedValue(makeSub())
    stripe.checkout.sessions.list.mockReset().mockResolvedValue({ data: [makeSession()] })
    stripe.charges.retrieve.mockReset().mockResolvedValue({ id: 'ch_1', refunded: false, payment_intent: 'pi_1' })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('subscription: branches the original file does not reach', () => {
    it.each([undefined, null])('IT-HOOK-29 falls back to the customer lookup when metadata is %s', async (metadata) => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ metadata }))
        vi.mocked(userIdForCustomer).mockResolvedValue(OTHER)
        await send('customer.subscription.updated', { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_user: OTHER })
    })

    it('IT-HOOK-30 prefers the period on the item over the one on the subscription', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({
            current_period_start: START + DAY, current_period_end: END + DAY,
        }))
        await send('customer.subscription.updated', { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({
            p_period_start: '2026-11-25T00:00:00.000Z', p_period_end: '2026-12-25T00:00:00.000Z',
        })
    })

    it('IT-HOOK-30b fills a field the item lacks from the subscription (start only on legacy)', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({
            items: { data: [{ current_period_end: END }] }, current_period_start: START,
        }))
        await send('customer.subscription.updated', { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_period_start: '2026-11-25T00:00:00.000Z', p_period_end: '2026-12-25T00:00:00.000Z' })
    })

    it('IT-HOOK-31 records an expired (unpaid) subscription even without a period end', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ status: 'unpaid', items: { data: [{}] } }))
        await send('customer.subscription.updated', { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_status: 'expired', p_period_end: null })
    })

    // F-NEW-40 (กลุ่มเดียวกับ F-06 ในเทสต์เดิม): ฝั่ง checkout บอก user A แต่ metadata ของ subscription บอก B
    it.fails('IT-HOOK-16b refuses a card checkout whose user differs from the subscription metadata user', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ metadata: { user_id: OTHER } }))
        await send('checkout.session.completed',
            makeSession({ mode: 'subscription', subscription: 'sub_1', client_reference_id: USER })).catch(() => { })
        noWrite()
    })
})

describe('checkout (PromptPay): branches the original file does not reach', () => {
    it('IT-HOOK-05b sends the checkout session id as the idempotency ref on every delivery', async () => {
        await send('checkout.session.completed', makeSession())
        await send('checkout.session.async_payment_succeeded', makeSession())
        const refs = sb.client.rpc.mock.calls.map((c) => (c[1] as { p_ref: string }).p_ref)
        expect(refs).toEqual(['cs_1', 'cs_1'])
    })

    it('IT-HOOK-32 treats a duplicate grant as success without the "not applied" alarm', async () => {
        sb.on('rpc:billing_grant_period', { data: { duplicate: true } })
        await expect(send('checkout.session.completed', makeSession())).resolves.toBeUndefined()
        expect(console.error).not.toHaveBeenCalled()
    })

    it('IT-HOOK-34 sends 0 and thb when Stripe gives no amount or currency', async () => {
        await send('checkout.session.completed', makeSession({ amount_total: null, currency: null }))
        expect(rpcCall()[1]).toMatchObject({ p_user: USER, p_plan_key: PLAN_KEY, p_amount: 0, p_currency: 'thb' })
    })
})

describe('disputes: branches the original file does not reach', () => {
    it('IT-HOOK-35 does not revoke anything for a dispute on a non-PromptPay charge', async () => {
        stripe.checkout.sessions.list.mockResolvedValue({ data: [] })
        await send('charge.dispute.created', { charge: 'ch_1' })
        expect(stripe.charges.retrieve).toHaveBeenCalledWith('ch_1')
        noWrite()
    })

    it('IT-HOOK-36 throws when the disputed charge cannot be loaded, so Stripe retries', async () => {
        stripe.charges.retrieve.mockRejectedValue(new Error('stripe down'))
        await expect(send('charge.dispute.created', { charge: 'ch_1' })).rejects.toThrow('stripe down')
        noWrite()
    })
})