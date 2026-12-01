import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { revalidatePath } from 'next/cache'
import { getAuthUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { getStripe, siteUrl } from '@/features/subscription/lib/stripe'
import { getOrCreateCustomer } from './customer'
import { getPlusPrices } from './plans'
import { serviceClient } from './service-client'
import { getUpgradeHref } from './upgrade'
import { syncSubscription } from './webhook'
import { cancelSubscription, openPortal, resumeSubscription, startCheckout } from './actions'
import { PLAN_OPTIONS, PROVIDER_CARD, PROVIDER_PROMPTPAY } from './options'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'

vi.mock('@/lib/auth/session', () => ({ getAuthUser: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/subscription/lib/stripe', () => ({ getStripe: vi.fn(), siteUrl: vi.fn() }))
vi.mock('./customer', () => ({ getOrCreateCustomer: vi.fn() }))
vi.mock('./plans', () => ({ getPlusPrices: vi.fn() }))
vi.mock('./service-client', () => ({ serviceClient: vi.fn() }))
vi.mock('./upgrade', () => ({ getUpgradeHref: vi.fn() }))
vi.mock('./webhook', () => ({ syncSubscription: vi.fn() }))

const SUBS = 'from:subscriptions'
const NOW = new Date('2026-11-25T12:00:00+07:00')
const FUTURE = '2026-12-25T00:00:00Z'
const PAST = '2026-11-01T00:00:00Z'
const stripe = {
    checkout: { sessions: { create: vi.fn() } },
    billingPortal: { sessions: { create: vi.fn() } },
    subscriptions: { update: vi.fn() },
}
let user: SupabaseMock // client bound to the signed-in user (RLS)
let admin: SupabaseMock // service role client

const sessionParams = () => stripe.checkout.sessions.create.mock.calls[0]![0]
const live = (over: Record<string, unknown>) =>
    user.on(SUBS, { data: { provider: PROVIDER_CARD, status: 'active', current_period_end: FUTURE, ...over } })

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    user = createSupabaseMock()
    admin = createSupabaseMock()
    vi.mocked(createClient).mockReset().mockResolvedValue(user.client as never)
    vi.mocked(serviceClient).mockReset().mockReturnValue(admin.client as never)
    vi.mocked(getAuthUser).mockReset().mockResolvedValue({ id: 'u1', email: 'a@example.com' } as never)
    vi.mocked(getStripe).mockReset().mockReturnValue(stripe as never)
    vi.mocked(siteUrl).mockReset().mockReturnValue('https://logify.test')
    vi.mocked(getUpgradeHref).mockReset().mockResolvedValue('/th/plus' as never)
    vi.mocked(getPlusPrices).mockReset().mockResolvedValue(
        Object.fromEntries(PLAN_OPTIONS.map((o) => [o, { id: `price_${o}` }])) as never)
    vi.mocked(getOrCreateCustomer).mockReset().mockResolvedValue('cus_1')
    vi.mocked(syncSubscription).mockReset().mockResolvedValue()
    vi.mocked(revalidatePath).mockClear()
    stripe.checkout.sessions.create.mockReset().mockResolvedValue({ url: 'https://checkout.stripe.test/s' })
    stripe.billingPortal.sessions.create.mockReset().mockResolvedValue({ url: 'https://portal.stripe.test/p' })
    stripe.subscriptions.update.mockReset().mockResolvedValue({})
    vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { vi.useRealTimers() })

const noCheckout = () => expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()

describe('startCheckout input and access', () => {
    it.each([['price_123', 'th'], ['', 'th'], ['card_month', 'fr'], ['card_month', '../evil'], ['constructor', 'en']])(
        'IT-CHK-01 rejects option %j with locale %j', async (option, locale) => {
            await expect(startCheckout(option, locale)).resolves.toEqual({ ok: false, code: 'error' })
            expect(getAuthUser).not.toHaveBeenCalled()
            noCheckout()
        })

    it('IT-CHK-02 asks a guest to log in', async () => {
        vi.mocked(getAuthUser).mockResolvedValue(null)
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'login' })
        noCheckout()
    })

    it('IT-CHK-03 is unavailable when sales are closed', async () => {
        vi.mocked(getUpgradeHref).mockResolvedValue(null as never)
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'unavailable' })
        noCheckout()
    })

    it('IT-CHK-04 is unavailable when the option has no price', async () => {
        vi.mocked(getPlusPrices).mockResolvedValue({} as never)
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'unavailable' })
        noCheckout()
    })
})

describe('startCheckout session', () => {
    it.each(['card_month', 'card_year'])('IT-CHK-05 creates a card subscription session for %s', async (option) => {
        await expect(startCheckout(option, 'th')).resolves.toEqual({ ok: true, url: 'https://checkout.stripe.test/s' })
        expect(sessionParams()).toEqual({
            customer: 'cus_1', client_reference_id: 'u1', locale: 'th',
            success_url: 'https://logify.test/th/settings/plan?checkout=success',
            cancel_url: 'https://logify.test/th/plus?checkout=cancel',
            mode: 'subscription', allowed_payment_method_types: ['card'],
            line_items: [{ price: `price_${option}`, quantity: 1 }],
            metadata: { user_id: 'u1', option }, subscription_data: { metadata: { user_id: 'u1' } },
        })
        expect(getOrCreateCustomer).toHaveBeenCalledWith('u1', 'a@example.com')
    })

    it.each(['promptpay_month', 'promptpay_year'])('IT-CHK-06 creates a one-off PromptPay session for %s', async (option) => {
        await startCheckout(option, 'en')
        expect(sessionParams()).toMatchObject({
            mode: 'payment', locale: 'en', allowed_payment_method_types: ['promptpay'],
            line_items: [{ price: `price_${option}`, quantity: 1 }],
            metadata: { user_id: 'u1', kind: 'promptpay', option },
            payment_intent_data: { metadata: { user_id: 'u1', option } },
        })
    })

    it('IT-CHK-07 reports an error when Stripe returns no URL', async () => {
        stripe.checkout.sessions.create.mockResolvedValue({ url: null })
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'error' })
    })

    it('IT-CHK-08 hides the Stripe error from the caller', async () => {
        stripe.checkout.sessions.create.mockRejectedValue(new Error('No such price'))
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'error' })
    })

    // GAP F-08: two quick calls create two payable sessions.
    it.fails('IT-CHK-09 creates the session with an idempotency key', async () => {
        await startCheckout('card_month', 'th')
        expect(stripe.checkout.sessions.create.mock.calls[0]![1]).toMatchObject({ idempotencyKey: expect.any(String) })
    })
})

describe('startCheckout with an existing subscription', () => {
    it('IT-CHK-10 looks only at open subscriptions of the signed-in user', async () => {
        await startCheckout('card_month', 'th')
        expect(user.ops(SUBS)).toContainEqual(['eq', 'user_id', 'u1'])
        expect(user.ops(SUBS)).toContainEqual(['in', 'status', ['active', 'trialing', 'past_due']])
    })

    it.each([
        ['card_month', PROVIDER_CARD], ['promptpay_month', PROVIDER_CARD],
        ['card_year', PROVIDER_PROMPTPAY], ['promptpay_year', null],
    ])('IT-CHK-11 refuses %s while a %s subscription is live', async (option, provider) => {
        live({ provider })
        await expect(startCheckout(option, 'th')).resolves.toEqual({ ok: false, code: 'already' })
        noCheckout()
    })

    it.each(['promptpay_month', 'promptpay_year'])('IT-CHK-12 lets a PromptPay member extend with %s', async (option) => {
        live({ provider: PROVIDER_PROMPTPAY })
        await expect(startCheckout(option, 'th')).resolves.toMatchObject({ ok: true })
    })

    it.each([
        ['active', null], ['trialing', FUTURE], ['past_due', PAST],
    ])('IT-CHK-13 counts %s with period end %s as live', async (status, current_period_end) => {
        live({ status, current_period_end })
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'already' })
    })

    it.each([
        ['active', PAST], ['trialing', PAST], ['active', NOW.toISOString()],
    ])('IT-CHK-14 lets a user buy again when %s ended at %s', async (status, current_period_end) => {
        live({ status, current_period_end })
        await expect(startCheckout('card_month', 'th')).resolves.toMatchObject({ ok: true })
    })

    it('IT-CHK-15 fails closed when the subscription lookup fails', async () => {
        user.on(SUBS, { error: { message: 'multiple rows' } })
        await expect(startCheckout('card_month', 'th')).resolves.toEqual({ ok: false, code: 'error' })
        noCheckout()
    })
})

describe('openPortal', () => {
    const CUS = 'from:billing_customers'

    it('IT-PORTAL-01 rejects an unknown locale', async () => {
        await expect(openPortal('fr')).resolves.toEqual({ ok: false, code: 'error' })
    })

    it('IT-PORTAL-02 asks a guest to log in', async () => {
        vi.mocked(getAuthUser).mockResolvedValue(null)
        await expect(openPortal('th')).resolves.toEqual({ ok: false, code: 'login' })
        expect(serviceClient).not.toHaveBeenCalled()
    })

    it('IT-PORTAL-03 opens the portal for the signed-in user only', async () => {
        admin.on(CUS, { data: { stripe_customer_id: 'cus_1' } })
        await expect(openPortal('en')).resolves.toEqual({ ok: true, url: 'https://portal.stripe.test/p' })
        expect(admin.ops(CUS)).toContainEqual(['eq', 'user_id', 'u1'])
        expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith(
            { customer: 'cus_1', return_url: 'https://logify.test/en/settings/plan' })
    })

    it('IT-PORTAL-04 is unavailable without a customer', async () => {
        await expect(openPortal('th')).resolves.toEqual({ ok: false, code: 'unavailable' })
        expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled()
    })

    it('IT-PORTAL-05 reports a database error', async () => {
        admin.on(CUS, { error: { message: 'boom' } })
        await expect(openPortal('th')).resolves.toEqual({ ok: false, code: 'error' })
    })
})

describe.each([
    ['cancelSubscription', cancelSubscription, true],
    ['resumeSubscription', resumeSubscription, false],
] as const)('%s', (_name, action, cancel) => {
    const own = () => admin.on(SUBS, { data: { provider_subscription_id: 'sub_mine' } })

    it('IT-SUB-01 rejects an unknown locale', async () => {
        await expect(action('fr')).resolves.toEqual({ ok: false, code: 'error' })
        expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    })

    it('IT-SUB-02 asks a guest to log in', async () => {
        vi.mocked(getAuthUser).mockResolvedValue(null)
        await expect(action('th')).resolves.toEqual({ ok: false, code: 'login' })
        expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    })

    it('IT-SUB-03 only picks a live card subscription owned by the caller', async () => {
        own()
        await action('th')
        expect(admin.ops(SUBS)).toEqual(expect.arrayContaining([
            ['eq', 'user_id', 'u1'], ['eq', 'provider', PROVIDER_CARD], ['in', 'status', ['active', 'trialing']],
        ]))
    })

    it('IT-SUB-04 updates Stripe, syncs and refreshes the plan page', async () => {
        own()
        await expect(action('en')).resolves.toEqual({ ok: true })
        expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub_mine', { cancel_at_period_end: cancel })
        expect(syncSubscription).toHaveBeenCalledWith(stripe, 'sub_mine')
        expect(revalidatePath).toHaveBeenCalledWith('/en/settings/plan')
    })

    it('IT-SUB-05 is unavailable without a card subscription', async () => {
        await expect(action('th')).resolves.toEqual({ ok: false, code: 'unavailable' })
        expect(stripe.subscriptions.update).not.toHaveBeenCalled()
    })

    it('IT-SUB-06 does not sync when Stripe refuses the change', async () => {
        own()
        stripe.subscriptions.update.mockRejectedValue(new Error('canceled already'))
        await expect(action('th')).resolves.toEqual({ ok: false, code: 'error' })
        expect(syncSubscription).not.toHaveBeenCalled()
    })

    // Current behaviour: Stripe has applied the change, the caller is still told it failed.
    it('IT-SUB-07 reports an error when the local sync fails', async () => {
        own()
        vi.mocked(syncSubscription).mockRejectedValue(new Error('db down'))
        await expect(action('th')).resolves.toEqual({ ok: false, code: 'error' })
        expect(revalidatePath).not.toHaveBeenCalled()
    })
})
