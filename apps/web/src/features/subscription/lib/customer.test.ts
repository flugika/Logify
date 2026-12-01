import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getStripe } from '@/features/subscription/lib/stripe'
import { serviceClient } from './service-client'
import { getOrCreateCustomer, userIdForCustomer } from './customer'
import { createSupabaseMock, type SupabaseMock } from '../../../../tests/mocks/supabase'

vi.mock('@/features/subscription/lib/stripe', () => ({ getStripe: vi.fn() }))
vi.mock('./service-client', () => ({ serviceClient: vi.fn() }))

const TABLE = 'from:billing_customers'
const create = vi.fn()
let sb: SupabaseMock
beforeEach(() => {
    sb = createSupabaseMock()
    vi.mocked(serviceClient).mockReset().mockReturnValue(sb.client as never)
    create.mockReset().mockResolvedValue({ id: 'cus_new' })
    vi.mocked(getStripe).mockReset().mockReturnValue({ customers: { create } } as never)
})

describe('getOrCreateCustomer', () => {
    it('IT-CUS-01 reuses the stored customer without calling Stripe', async () => {
        sb.on(TABLE, { data: { stripe_customer_id: 'cus_old' } })
        await expect(getOrCreateCustomer('u1')).resolves.toBe('cus_old')
        expect(create).not.toHaveBeenCalled()
        expect(sb.ops(TABLE)).toContainEqual(['eq', 'user_id', 'u1'])
    })

    it('IT-CUS-02 creates a customer and stores the binding', async () => {
        sb.on(TABLE, { data: null }).on(TABLE, { error: null })
        await expect(getOrCreateCustomer('u1', 'a@example.com')).resolves.toBe('cus_new')
        expect(create.mock.calls[0]![0]).toEqual({ email: 'a@example.com', metadata: { user_id: 'u1' } })
        expect(sb.ops(TABLE)).toEqual([['insert', { user_id: 'u1', stripe_customer_id: 'cus_new' }]])
    })

    it.each([null, undefined])('IT-CUS-03 omits the email when it is %s', async (email) => {
        await getOrCreateCustomer('u1', email)
        expect(create.mock.calls[0]![0].email).toBeUndefined()
    })

    it('IT-CUS-04 returns the customer stored by a concurrent request', async () => {
        sb.on(TABLE, { data: null })
            .on(TABLE, { error: { message: 'duplicate key', code: '23505' } })
            .on(TABLE, { data: { stripe_customer_id: 'cus_winner' } })
        await expect(getOrCreateCustomer('u1')).resolves.toBe('cus_winner')
    })

    it('IT-CUS-05 throws the insert error when no binding exists afterwards', async () => {
        sb.on(TABLE, { data: null }).on(TABLE, { error: { message: 'db down' } }).on(TABLE, { data: null })
        await expect(getOrCreateCustomer('u1')).rejects.toEqual({ message: 'db down' })
    })

    it('IT-CUS-06 does not create a customer when the lookup fails', async () => {
        sb.on(TABLE, { error: { message: 'boom' } })
        await expect(getOrCreateCustomer('u1')).rejects.toEqual({ message: 'boom' })
        expect(create).not.toHaveBeenCalled()
    })

    it('IT-CUS-07 does not store anything when Stripe fails', async () => {
        create.mockRejectedValue(new Error('stripe down'))
        await expect(getOrCreateCustomer('u1')).rejects.toThrow('stripe down')
        expect(sb.client.from).toHaveBeenCalledTimes(1)
    })

    // GAP F-09: two concurrent first requests create two Stripe customers; one is left orphaned.
    it.fails('IT-CUS-08 creates the Stripe customer with an idempotency key', async () => {
        await getOrCreateCustomer('u1')
        expect(create.mock.calls[0]![1]).toMatchObject({ idempotencyKey: expect.any(String) })
    })
})

describe('userIdForCustomer', () => {
    it('IT-CUS-09 looks the user up by customer id', async () => {
        sb.on(TABLE, { data: { user_id: 'u1' } })
        await expect(userIdForCustomer('cus_1')).resolves.toBe('u1')
        expect(sb.ops(TABLE)).toContainEqual(['eq', 'stripe_customer_id', 'cus_1'])
    })

    it('IT-CUS-10 returns null for an unknown customer', async () => {
        await expect(userIdForCustomer('cus_x')).resolves.toBeNull()
    })

    it('IT-CUS-11 throws on a database error', async () => {
        sb.on(TABLE, { error: { message: 'boom' } })
        await expect(userIdForCustomer('cus_1')).rejects.toEqual({ message: 'boom' })
    })
})
