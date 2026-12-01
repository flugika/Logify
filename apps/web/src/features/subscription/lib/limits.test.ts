import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
const result = vi.hoisted(() => ({ value: { data: null as unknown, error: null as unknown } }))
const inFn = vi.hoisted(() => vi.fn())
vi.mock('./service-client', () => ({
  serviceClient: () => ({
    from: () => ({ select: () => ({ in: (...a: unknown[]) => (inFn(...a), Promise.resolve(result.value)) }) }),
  }),
}))

import { getPlanMatrix } from './limits'

const row = (plan: unknown, feature: unknown, enabled: unknown, value: unknown) => ({ plan, feature, enabled, value })

beforeEach(() => {
  result.value = { data: [], error: null }
  inFn.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getPlanMatrix', () => {
  it('UT-LIM-01: queries only free and creator_plus', async () => {
    await getPlanMatrix()
    expect(inFn).toHaveBeenCalledWith('plan.key', ['free', 'creator_plus'])
  })

  it('UT-LIM-02: maps free/plus cells per feature', async () => {
    result.value.data = [
      row({ key: 'free' }, { key: 'workspace.max_count' }, true, 1),
      row({ key: 'creator_plus' }, { key: 'workspace.max_count' }, true, -1),
    ]
    expect(await getPlanMatrix()).toEqual({
      'workspace.max_count': { free: { enabled: true, value: 1 }, plus: { enabled: true, value: -1 } },
    })
  })

  it('UT-LIM-03: embedded relation may be an array (PostgREST)', async () => {
    result.value.data = [row([{ key: 'creator_plus' }], [{ key: 'article.schedule' }], true, null)]
    expect((await getPlanMatrix())['article.schedule']?.plus).toEqual({ enabled: true, value: null })
  })

  it('UT-LIM-04: missing side defaults to disabled cell', async () => {
    result.value.data = [row({ key: 'creator_plus' }, { key: 'share.hd' }, true, null)]
    expect((await getPlanMatrix())['share.hd']).toEqual({
      free: { enabled: false, value: null },
      plus: { enabled: true, value: null },
    })
  })

  it('UT-LIM-05: unknown feature keys are skipped', async () => {
    result.value.data = [row({ key: 'free' }, { key: 'made.up' }, true, null)]
    expect(await getPlanMatrix()).toEqual({})
  })

  it('UT-LIM-06: other plans (staff) are skipped even if returned', async () => {
    result.value.data = [row({ key: 'staff' }, { key: 'share.hd' }, true, null)]
    expect(await getPlanMatrix()).toEqual({})
  })

  it('UT-LIM-07: rows with missing plan/feature are skipped', async () => {
    result.value.data = [row(null, { key: 'share.hd' }, true, null), row({ key: 'free' }, null, true, null)]
    expect(await getPlanMatrix()).toEqual({})
  })

  it('UT-LIM-08: non-number value becomes null; numeric 0 is kept', async () => {
    result.value.data = [
      row({ key: 'free' }, { key: 'collection.max_count' }, true, '5'),
      row({ key: 'creator_plus' }, { key: 'collection.max_count' }, true, 0),
    ]
    const m = await getPlanMatrix()
    expect(m['collection.max_count']?.free.value).toBeNull()
    expect(m['collection.max_count']?.plus.value).toBe(0)
  })

  it('UT-LIM-09: enabled is true only for strict boolean true', async () => {
    result.value.data = [
      row({ key: 'free' }, { key: 'share.hd' }, 'true', null),
      row({ key: 'creator_plus' }, { key: 'share.hd' }, 1, null),
    ]
    const c = (await getPlanMatrix())['share.hd']!
    expect(c.free.enabled).toBe(false)
    expect(c.plus.enabled).toBe(false)
  })

  it('UT-LIM-10: supabase error → {} and logs', async () => {
    result.value = { data: null, error: new Error('boom') }
    expect(await getPlanMatrix()).toEqual({})
    expect(console.error).toHaveBeenCalled()
  })

  it('UT-LIM-11: null data → {}', async () => {
    result.value = { data: null, error: null }
    expect(await getPlanMatrix()).toEqual({})
  })
})
