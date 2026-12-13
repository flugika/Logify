import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), guard: vi.fn() }))
vi.mock('@/lib/auth/guards', () => ({ requireModerator: m.guard }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.rpc }) }))

import { fetchApiSummary, fetchErrorTail } from './actions'

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: [], error: null })
  m.guard.mockReset().mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('monitor actions', () => {
  it('MON-ACT-01 fetchApiSummary passes an allowed window; others never reach the DB', async () => {
    m.rpc.mockResolvedValue({ data: { totals: { n: 1 } }, error: null })
    expect(await fetchApiSummary(60)).toEqual({ ok: true, data: { totals: { n: 1 } } })
    expect(m.rpc).toHaveBeenCalledWith('admin_api_summary', { p_minutes: 60 })
    expect(await fetchApiSummary(7)).toEqual({ ok: false, error: 'bad_window' })
    expect(m.rpc).toHaveBeenCalledTimes(1)
  })
  it.each([
    [{ code: '42501', message: 'forbidden' }, 'forbidden'],
    [{ code: '42883', message: 'function does not exist' }, 'not_ready'],
    [{ code: 'PGRST202', message: 'Could not find the function' }, 'not_ready'],
    [{ message: 'weird' }, 'failed'],
  ])('MON-ACT-02 maps %j -> %s', async (err, code) => {
    m.rpc.mockResolvedValue({ data: null, error: err })
    expect(await fetchApiSummary(15)).toEqual({ ok: false, error: code })
    expect(await fetchErrorTail(0)).toEqual({ ok: false, error: code })
  })
  it('MON-ACT-03 fetchErrorTail sanitises the cursor and returns lines', async () => {
    m.rpc.mockResolvedValue({ data: [{ id: 5 }], error: null })
    expect(await fetchErrorTail(12.9)).toEqual({ ok: true, lines: [{ id: 5 }] })
    expect(m.rpc).toHaveBeenLastCalledWith('admin_errors_tail', { p_after: 12, p_limit: 100 })
    await fetchErrorTail(-5); await fetchErrorTail(NaN)
    expect(m.rpc).toHaveBeenLastCalledWith('admin_errors_tail', { p_after: 0, p_limit: 100 })
    m.rpc.mockResolvedValue({ data: null, error: null })
    expect(await fetchErrorTail(0)).toEqual({ ok: true, lines: [] })
  })
  it('MON-ACT-04 a failed guard aborts before the DB', async () => {
    m.guard.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
    await expect(fetchApiSummary(60)).rejects.toThrow()
    await expect(fetchErrorTail(0)).rejects.toThrow()
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
