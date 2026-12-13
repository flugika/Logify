import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.rpc }) }))

import { BOUNDS, FLUSH_MS, SLOW_MS, _reset, _setEnabled, bucketOf, flushApi, recordApi, withApiMetrics } from './api-metrics'

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T10:00:00Z'))
  _reset(); _setEnabled(true)
  m.rpc.mockReset().mockResolvedValue({ error: null })
  vi.spyOn(console, 'error').mockImplementation(() => { })
})
afterEach(() => { _setEnabled(false); _reset(); vi.useRealTimers() })

type Row = { route: string; method: string; status: number; n: number; sum_ms: number; max_ms: number; buckets: number[] }
type Slow = { route: string; method: string; status: number; ms: number }
const sent = () => m.rpc.mock.calls[0][1] as { p_rows: Row[]; p_slow: Slow[] }

describe('bucketOf', () => {
  it('API-MET-01 maps ms to the 7 histogram buckets (boundaries inclusive)', () => {
    expect(BOUNDS).toEqual([50, 100, 250, 500, 1000, 2500])
    expect([0, 50, 51, 100, 250, 500, 1000, 2500, 2501, 99999].map(bucketOf)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 6, 6])
  })
})

describe('recordApi + flushApi', () => {
  it('API-MET-02 aggregates per route/method/status and sends one RPC', async () => {
    recordApi('/api/x', 'get', 200, 30); recordApi('/api/x', 'GET', 200, 600); recordApi('/api/x', 'GET', 500, 10)
    await flushApi()
    expect(m.rpc).toHaveBeenCalledTimes(1)
    const rows = sent().p_rows
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.status === 200)).toEqual({ route: '/api/x', method: 'GET', status: 200, n: 2, sum_ms: 630, max_ms: 600, buckets: [1, 0, 0, 0, 1, 0, 0] })
    expect(rows.find((r) => r.status === 500)!.n).toBe(1)
  })
  it('API-MET-03 keeps slow samples (>= SLOW_MS) and a second flush sends nothing', async () => {
    recordApi('/api/s', 'POST', 200, SLOW_MS + 1); recordApi('/api/s', 'POST', 200, 10)
    await flushApi()
    expect(sent().p_slow).toEqual([{ route: '/api/s', method: 'POST', status: 200, ms: SLOW_MS + 1 }])
    await flushApi()
    expect(m.rpc).toHaveBeenCalledTimes(1)
  })
  it('API-MET-04 ignores invalid route / method / status / duration', async () => {
    recordApi('api/x', 'GET', 200, 1); recordApi('/ok', 'TRACE', 200, 1); recordApi('/ok', 'GET', 99, 1); recordApi('/ok', 'GET', 200, NaN)
    recordApi('/bad route?x=1', 'GET', 200, 1)
    await flushApi()
    expect(m.rpc).not.toHaveBeenCalled()
  })
  it('API-MET-05 flushes by itself after FLUSH_MS, and immediately when the last flush is old', async () => {
    recordApi('/api/t', 'GET', 200, 5)
    expect(m.rpc).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(FLUSH_MS + 10)
    expect(m.rpc).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(FLUSH_MS + 10)
    recordApi('/api/t', 'GET', 200, 5)
    await vi.advanceTimersByTimeAsync(10)
    expect(m.rpc).toHaveBeenCalledTimes(2)
  })
  it('API-MET-06 never throws: rpc error / reject are logged and the batch is dropped', async () => {
    m.rpc.mockResolvedValueOnce({ error: { message: 'boom' } })
    recordApi('/api/e', 'GET', 200, 5); await flushApi()
    m.rpc.mockRejectedValueOnce(new Error('net'))
    recordApi('/api/e', 'GET', 200, 5); await expect(flushApi()).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalled()
  })
  it('API-MET-07 disabled (tests) = no recording', async () => {
    _setEnabled(false)
    recordApi('/api/x', 'GET', 200, 5); await flushApi()
    expect(m.rpc).not.toHaveBeenCalled()
  })
})

describe('withApiMetrics', () => {
  it('API-MET-08 records the response status and returns the same response', async () => {
    const res = new Response(null, { status: 404 })
    const h = withApiMetrics(async (_r: Request) => res, '/api/w')
    expect(await h(new Request('http://t/api/w', { method: 'POST' }))).toBe(res)
    await flushApi()
    expect(sent().p_rows[0]).toMatchObject({ route: '/api/w', method: 'POST', status: 404, n: 1 })
  })
  it('API-MET-09 a throwing handler is counted as 500 and the error is rethrown', async () => {
    const h = withApiMetrics((_r: Request) => { throw new Error('x') }, '/api/w')
    await expect(h(new Request('http://t/api/w'))).rejects.toThrow('x')
    await flushApi()
    expect(sent().p_rows[0]).toMatchObject({ method: 'GET', status: 500 })
  })
})
