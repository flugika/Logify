import { describe, it, expect, vi, beforeEach } from 'vitest'
import type Stripe from 'stripe'
import { handleStripeEvent } from './webhook'
import { serviceClient } from './service-client'
import { userIdForCustomer } from './customer'
import { PLAN_KEY, PROMPTPAY_MONTHS, PROVIDER_CARD } from './options'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'

vi.mock('./service-client', () => ({ serviceClient: vi.fn() }))
vi.mock('./customer', () => ({ userIdForCustomer: vi.fn() }))

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const START = Date.UTC(2026, 10, 25) / 1000
const END = Date.UTC(2026, 11, 25) / 1000
const PROMPTPAY = Object.entries(PROMPTPAY_MONTHS) as [string, number][]
const OPTION = PROMPTPAY[0]![0]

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
/** The arguments of the single RPC that was made. */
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

describe('subscription events', () => {
    const TYPES = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']

    it.each(TYPES)('IT-HOOK-06 %s writes the state fetched from Stripe', async (type) => {
        await send(type, { id: 'sub_1', status: 'canceled' })
        expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith('sub_1')
        expect(rpcCall()).toEqual(['billing_upsert_subscription', {
            p_user: USER, p_provider: PROVIDER_CARD, p_ref: 'sub_1', p_plan_key: PLAN_KEY, p_status: 'active',
            p_started: '2026-11-25T00:00:00.000Z', p_period_start: '2026-11-25T00:00:00.000Z',
            p_period_end: '2026-12-25T00:00:00.000Z', p_cancel_at_period_end: false,
        }])
    })

    it.each([
        ['active', 'active'], ['trialing', 'trialing'], ['past_due', 'past_due'], ['canceled', 'canceled'],
        ['unpaid', 'expired'], ['incomplete_expired', 'expired'], ['paused', 'expired'],
    ])('IT-HOOK-07 maps Stripe status %s to %s', async (status, expected) => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ status }))
        await send(TYPES[1]!, { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_status: expected })
    })

    it.each(['incomplete', 'a_future_status'])('IT-HOOK-07b grants nothing for status %s', async (status) => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ status }))
        await send(TYPES[0]!, { id: 'sub_1' })
        noWrite()
    })

    it('IT-HOOK-08 passes cancel_at_period_end through', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ cancel_at_period_end: true }))
        await send(TYPES[1]!, { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_status: 'active', p_cancel_at_period_end: true })
    })

    it('IT-HOOK-05 sends identical arguments when the same event is delivered twice', async () => {
        await send(TYPES[1]!, { id: 'sub_1' })
        await send(TYPES[1]!, { id: 'sub_1' })
        const [first, second] = sb.client.rpc.mock.calls
        expect(second).toEqual(first)
    })

    it('IT-HOOK-18 reads the period from the subscription when the item has none (old API)', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(
            makeSub({ items: { data: [] }, current_period_start: START, current_period_end: END }))
        await send(TYPES[1]!, { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_period_end: '2026-12-25T00:00:00.000Z' })
    })

    it.each(['active', 'trialing', 'past_due'])('IT-HOOK-19 throws for a %s subscription with no period end', async (status) => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ status, items: { data: [{}] } }))
        await expect(send(TYPES[1]!, { id: 'sub_1' })).rejects.toThrow('no period end')
        noWrite()
    })

    it('IT-HOOK-09 records a canceled subscription even without a period end', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ status: 'canceled', items: { data: [{}] } }))
        await send(TYPES[2]!, { id: 'sub_1' })
        expect(rpcCall()[1]).toMatchObject({ p_status: 'canceled', p_period_end: null })
    })

    it.each(['cus_1', { id: 'cus_1' }])('IT-HOOK-20 finds the user by customer %j when metadata is missing', async (customer) => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ metadata: {}, customer }))
        vi.mocked(userIdForCustomer).mockResolvedValue(OTHER)
        await send(TYPES[1]!, { id: 'sub_1' })
        expect(userIdForCustomer).toHaveBeenCalledWith('cus_1')
        expect(rpcCall()[1]).toMatchObject({ p_user: OTHER })
    })

    it('IT-HOOK-13 logs and grants nothing when no user can be found', async () => {
        stripe.subscriptions.retrieve.mockResolvedValue(makeSub({ metadata: { user_id: 'not-a-uuid' } }))
        await send(TYPES[1]!, { id: 'sub_1' })
        noWrite()
        expect(console.error).toHaveBeenCalledWith('[stripe] subscription without known user', 'sub_1')
    })

    // GAP F-06: metadata wins and is never compared with the stored customer binding.
    it.fails('IT-HOOK-16 refuses metadata that disagrees with the user bound to the customer', async () => {
        vi.mocked(userIdForCustomer).mockResolvedValue(OTHER)
        await send(TYPES[1]!, { id: 'sub_1' }).catch(() => { })
        noWrite()
    })

    it('IT-HOOK-14 throws the database error so Stripe retries', async () => {
        sb.on('rpc:billing_upsert_subscription', { error: { message: 'db down' } })
        await expect(send(TYPES[1]!, { id: 'sub_1' })).rejects.toEqual({ message: 'db down' })
    })

    it('IT-HOOK-14b throws when Stripe cannot be reached', async () => {
        stripe.subscriptions.retrieve.mockRejectedValue(new Error('stripe down'))
        await expect(send(TYPES[1]!, { id: 'sub_1' })).rejects.toThrow('stripe down')
        noWrite()
    })
})

describe('checkout events', () => {
    const DONE = 'checkout.session.completed'
    const ASYNC = 'checkout.session.async_payment_succeeded'

    it.each(['sub_1', { id: 'sub_1' }])('IT-HOOK-04 syncs the card subscription %j immediately', async (subscription) => {
        await send(DONE, makeSession({ mode: 'subscription', subscription }))
        expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith('sub_1')
        expect(rpcCall()[0]).toBe('billing_upsert_subscription')
    })

    it.each(PROMPTPAY)('IT-HOOK-15 grants %s PromptPay for %i month(s) with the paid amount', async (option, months) => {
        await send(DONE, makeSession({ metadata: { kind: 'promptpay', option } }))
        expect(rpcCall()).toEqual(['billing_grant_period', {
            p_user: USER, p_plan_key: PLAN_KEY, p_ref: 'cs_1', p_months: months, p_amount: 9900, p_currency: 'thb',
        }])
    })

    it('IT-HOOK-21 grants on async_payment_succeeded', async () => {
        await send(ASYNC, makeSession())
        expect(rpcCall()[0]).toBe('billing_grant_period')
    })

    it.each([
        ['unpaid', { payment_status: 'unpaid' }],
        ['no_payment_required', { payment_status: 'no_payment_required' }],
        ['not PromptPay', { metadata: { option: OPTION } }],
        ['setup mode', { mode: 'setup' }],
        ['subscription mode without an id', { mode: 'subscription', subscription: null }],
    ])('IT-HOOK-22 grants nothing when the session is %s', async (_name, over) => {
        await send(DONE, makeSession(over))
        noWrite()
    })

    it.each([undefined, '', 'nope', 'constructor', '__proto__'])('IT-HOOK-23 throws for the bad option %j', async (option) => {
        await expect(send(DONE, makeSession({ metadata: { kind: 'promptpay', option } }))).rejects.toThrow('bad option')
        noWrite()
    })

    it('IT-HOOK-24 uses metadata.user_id when client_reference_id is null', async () => {
        await send(DONE, makeSession({ client_reference_id: null, metadata: { kind: 'promptpay', option: OPTION, user_id: OTHER } }))
        expect(rpcCall()[1]).toMatchObject({ p_user: OTHER })
    })

    it.each([null, '', 'abc'])('IT-HOOK-13b grants nothing when the user id is %j', async (id) => {
        await send(DONE, makeSession({ client_reference_id: id }))
        noWrite()
        expect(console.error).toHaveBeenCalled()
    })

    it('IT-HOOK-14c throws the grant error so Stripe retries', async () => {
        sb.on('rpc:billing_grant_period', { error: { message: 'db down' } })
        await expect(send(DONE, makeSession())).rejects.toEqual({ message: 'db down' })
    })

    it('IT-HOOK-25 logs a payment that could not be applied and does not ask for a retry', async () => {
        sb.on('rpc:billing_grant_period', { data: { unapplied: true } })
        await expect(send(DONE, makeSession())).resolves.toBeUndefined()
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('NOT APPLIED'), 'cs_1', USER)
    })
})

describe('refunds and disputes', () => {
    const charge = { id: 'ch_1', refunded: true, payment_intent: 'pi_1' }

    it.each(['pi_1', { id: 'pi_1' }])('IT-HOOK-10 revokes the PromptPay period after a full refund (%j)', async (pi) => {
        await send('charge.refunded', { ...charge, payment_intent: pi })
        expect(stripe.checkout.sessions.list).toHaveBeenCalledWith({ payment_intent: 'pi_1', limit: 1 })
        expect(rpcCall()).toEqual(['billing_revoke_period', { p_ref: 'cs_1' }])
    })

    it('IT-HOOK-10b keeps access after a partial refund', async () => {
        await send('charge.refunded', { ...charge, refunded: false })
        noWrite()
    })

    it('IT-HOOK-10c ignores a charge without a payment intent', async () => {
        await send('charge.refunded', { ...charge, payment_intent: null })
        expect(stripe.checkout.sessions.list).not.toHaveBeenCalled()
        noWrite()
    })

    it.each([
        ['there is no session', []],
        ['the session is not PromptPay', [makeSession({ metadata: {} })]],
    ])('IT-HOOK-10d revokes nothing when %s', async (_name, data) => {
        stripe.checkout.sessions.list.mockResolvedValue({ data })
        await send('charge.refunded', charge)
        noWrite()
    })

    it.each(['ch_1', { id: 'ch_1' }])('IT-HOOK-26 revokes as soon as a dispute is opened (%j)', async (ref) => {
        await send('charge.dispute.created', { charge: ref })
        expect(stripe.charges.retrieve).toHaveBeenCalledWith('ch_1')
        expect(rpcCall()).toEqual(['billing_revoke_period', { p_ref: 'cs_1' }])
    })

    it('IT-HOOK-14d throws the revoke error so Stripe retries', async () => {
        sb.on('rpc:billing_revoke_period', { error: { message: 'db down' } })
        await expect(send('charge.refunded', charge)).rejects.toEqual({ message: 'db down' })
    })
})

describe('other events', () => {
    it.each(['invoice.paid', 'invoice.payment_failed', 'customer.created', 'unknown.event'])(
        'IT-HOOK-12 ignores %s', async (type) => {
            await expect(send(type, {})).resolves.toBeUndefined()
            noWrite()
            expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled()
        })
})
