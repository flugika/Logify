import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOOKUP, PLAN_OPTIONS } from './options'

// Uses the REAL ./options (the option keys changed from monthly/yearly to card_month/... and this test silently kept the old ones).
// Only the first two options are used, so adding another plan option later does not break these tests.
const [A, B] = PLAN_OPTIONS
const KEY_A = LOOKUP[A]
const KEY_B = LOOKUP[B]

const list = vi.hoisted(() => vi.fn())
vi.mock('@/features/subscription/lib/stripe', () => ({ getStripe: () => ({ prices: { list } }) }))

const price = (lookup_key: string, unit_amount: number | null, id = `price_${lookup_key}`) => ({ id, lookup_key, unit_amount, currency: 'thb' })

async function load() {
  vi.resetModules()
  return (await import('./plans')).getPlusPrices
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-26T00:00:00Z'))
  list.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.useRealTimers())

describe('getPlusPrices', () => {
  it('IT-PLN-01: requests active prices by the lookup keys of every plan option', async () => {
    list.mockResolvedValue({ data: [] })
    await (await load())()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      lookup_keys: expect.arrayContaining(PLAN_OPTIONS.map((o) => LOOKUP[o])),
      active: true,
    }))
  })

  it('IT-PLN-02: maps each option to {id, amount, currency}', async () => {
    list.mockResolvedValue({ data: [price(KEY_A, 9900), price(KEY_B, 99000)] })
    const r = await (await load())()
    expect(r[A]).toEqual({ id: `price_${KEY_A}`, amount: 9900, currency: 'thb' })
    expect(r[B]).toEqual({ id: `price_${KEY_B}`, amount: 99000, currency: 'thb' })
  })

  it('IT-PLN-03: unit_amount null (metered/tiered) is skipped', async () => {
    list.mockResolvedValue({ data: [price(KEY_A, null), price(KEY_B, 99000)] })
    expect(Object.keys(await (await load())())).toEqual([B])
  })

  it('IT-PLN-04: unit_amount 0 is kept (free price is still a price)', async () => {
    list.mockResolvedValue({ data: [price(KEY_A, 0)] })
    expect((await (await load())())[A]?.amount).toBe(0)
  })

  it('IT-PLN-05: unrelated lookup keys are ignored', async () => {
    list.mockResolvedValue({ data: [price('other', 100)] })
    expect(await (await load())()).toEqual({})
  })

  it('IT-PLN-06: result is cached for 10 minutes', async () => {
    list.mockResolvedValue({ data: [price(KEY_A, 9900)] })
    const get = await load()
    await get()
    vi.advanceTimersByTime(10 * 60_000 - 1)
    await get()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('IT-PLN-07: cache expires at 10 minutes and refetches new price', async () => {
    list.mockResolvedValueOnce({ data: [price(KEY_A, 9900)] }).mockResolvedValueOnce({ data: [price(KEY_A, 12900)] })
    const get = await load()
    await get()
    vi.advanceTimersByTime(10 * 60_000)
    expect((await get())[A]?.amount).toBe(12900)
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('IT-PLN-08: Stripe error with no cache → {} (page still renders)', async () => {
    list.mockRejectedValue(new Error('stripe down'))
    expect(await (await load())()).toEqual({})
    expect(console.error).toHaveBeenCalled()
  })

  it('IT-PLN-09: Stripe error after expiry serves stale cache', async () => {
    list.mockResolvedValueOnce({ data: [price(KEY_A, 9900)] }).mockRejectedValueOnce(new Error('x'))
    const get = await load()
    await get()
    vi.advanceTimersByTime(11 * 60_000)
    expect((await get())[A]?.amount).toBe(9900)
  })

  it('IT-PLN-10: failed fetch is not cached (next call retries)', async () => {
    list.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ data: [price(KEY_A, 9900)] })
    const get = await load()
    await get()
    expect((await get())[A]?.amount).toBe(9900)
  })

  // F-NEW-16: currency is not validated — a lookup_key pointing at another currency is shown as-is (intended: Stripe is the single source of prices)
  it('IT-PLN-11: currency is passed through from Stripe unchanged', async () => {
    list.mockResolvedValue({ data: [{ id: 'p', lookup_key: KEY_A, unit_amount: 500, currency: 'usd' }] })
    expect((await (await load())())[A]?.currency).toBe('usd')
  })
})
