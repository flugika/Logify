import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// mock เองเพื่อไม่พึ่งคลาส Stripe จริง (ตัวจริงไม่เปิดเผย key ออกมาเป็น property)
vi.mock('stripe', () => ({ default: class FakeStripe { constructor(public key: string) {} } }))

const saved = { ...process.env }
beforeEach(() => {
  vi.resetModules()
  delete process.env.STRIPE_SECRET_KEY
  delete process.env.NEXT_PUBLIC_SITE_URL
})
afterEach(() => {
  process.env = { ...saved }
})

describe('getStripe', () => {
  it('UT-STR-01: throws a clear error when STRIPE_SECRET_KEY is missing', async () => {
    const { getStripe } = await import('./stripe')
    expect(() => getStripe()).toThrow('STRIPE_SECRET_KEY is not set')
  })

  it('UT-STR-02: throws on empty-string key', async () => {
    process.env.STRIPE_SECRET_KEY = ''
    const { getStripe } = await import('./stripe')
    expect(() => getStripe()).toThrow()
  })

  it('UT-STR-03: builds a client with the key and reuses it (singleton)', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123'
    const { getStripe } = await import('./stripe')
    const a = getStripe() as unknown as { key: string }
    expect(a.key).toBe('sk_test_123')
    expect(getStripe()).toBe(a as never)
  })

  it('UT-STR-04: a failed call does not poison later calls once key is set', async () => {
    const { getStripe } = await import('./stripe')
    expect(() => getStripe()).toThrow()
    process.env.STRIPE_SECRET_KEY = 'sk_test_late'
    expect(() => getStripe()).not.toThrow()
  })
})

describe('siteUrl', () => {
  it('UT-STR-10: defaults to localhost:3000', async () => {
    const { siteUrl } = await import('./stripe')
    expect(siteUrl()).toBe('http://localhost:3000')
  })

  it('UT-STR-11: strips one trailing slash', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://logify.example/'
    const { siteUrl } = await import('./stripe')
    expect(siteUrl()).toBe('https://logify.example')
  })

  it('UT-STR-12: keeps path-less URL unchanged', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://logify.example'
    const { siteUrl } = await import('./stripe')
    expect(siteUrl()).toBe('https://logify.example')
  })

  // F-NEW-17 (obs P3): ตัด "/" ตัวเดียว; env ที่เป็น "" ไม่ตกไป default (?? ไม่ใช่ ||) → success_url กลายเป็น "/th/..." แบบ relative ซึ่ง Stripe ปฏิเสธ
  it.fails('UT-STR-13: empty NEXT_PUBLIC_SITE_URL falls back to default', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = ''
    const { siteUrl } = await import('./stripe')
    expect(siteUrl()).toBe('http://localhost:3000')
  })
})
