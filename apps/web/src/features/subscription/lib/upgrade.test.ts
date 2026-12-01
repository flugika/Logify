import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
const q = vi.hoisted(() => ({ res: { data: null as unknown, error: null as unknown }, neq: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (t: string) => (q.from(t), { select: () => ({ neq: (...a: unknown[]) => (q.neq(...a), { limit: () => Promise.resolve(q.res) }) }) }),
  }),
}))

import { PLUS_PATH, getUpgradeHref } from './upgrade'

beforeEach(() => {
  q.res = { data: [], error: null }
  q.neq.mockClear()
  q.from.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getUpgradeHref', () => {
  it('UT-UPG-01: a paid plan on sale → locale-prefixed href', async () => {
    q.res.data = [{ key: 'creator_plus' }]
    expect(await getUpgradeHref('th')).toBe(`/th/${PLUS_PATH}`)
    expect(await getUpgradeHref('en')).toBe(`/en/${PLUS_PATH}`)
  })

  it('UT-UPG-02: only Free visible → null ("coming soon")', async () => {
    q.res.data = []
    expect(await getUpgradeHref('th')).toBeNull()
  })

  it('UT-UPG-03: asks plans table excluding free', async () => {
    await getUpgradeHref('th')
    expect(q.from).toHaveBeenCalledWith('plans')
    expect(q.neq).toHaveBeenCalledWith('key', 'free')
  })

  it('UT-UPG-04: DB error fails closed (null) and logs', async () => {
    q.res = { data: null, error: new Error('rls') }
    expect(await getUpgradeHref('th')).toBeNull()
    expect(console.error).toHaveBeenCalled()
  })

  it('UT-UPG-05: null data → null', async () => {
    q.res = { data: null, error: null }
    expect(await getUpgradeHref('th')).toBeNull()
  })

  it('UT-UPG-06: PLUS_PATH matches the (public)/plus route', () => {
    expect(PLUS_PATH).toBe('plus')
  })
})
