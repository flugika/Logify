import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const create = vi.hoisted(() => vi.fn(() => ({ marker: Math.random() })))
vi.mock('@supabase/supabase-js', () => ({ createClient: create }))

const saved = { ...process.env }
beforeEach(() => {
  vi.resetModules()
  create.mockClear()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
})
afterEach(() => {
  process.env = { ...saved }
})

describe('serviceClient', () => {
  it('SEC-SVC-01: throws if URL is missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    const { serviceClient } = await import('./service-client')
    expect(() => serviceClient()).toThrow(/not set/)
  })

  it('SEC-SVC-02: throws if service role key is missing', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const { serviceClient } = await import('./service-client')
    expect(() => serviceClient()).toThrow(/not set/)
  })

  it('SEC-SVC-03: error message never contains the key value', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    const { serviceClient } = await import('./service-client')
    try { serviceClient() } catch (e) { expect(String((e as Error).message)).not.toContain('service-key') }
  })

  it('SEC-SVC-04: creates client without persisting session or refreshing tokens', async () => {
    const { serviceClient } = await import('./service-client')
    serviceClient()
    expect(create).toHaveBeenCalledWith('http://127.0.0.1:54321', 'service-key', {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  })

  it('SEC-SVC-05: is a singleton', async () => {
    const { serviceClient } = await import('./service-client')
    expect(serviceClient()).toBe(serviceClient())
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('SEC-SVC-06: service key is read from a non-NEXT_PUBLIC variable', async () => {
    const src = await import('node:fs').then((f) => f.readFileSync(new URL('./service-client.ts', import.meta.url), 'utf8'))
    expect(src).not.toMatch(/NEXT_PUBLIC_[A-Z_]*SERVICE/)
  })
})
