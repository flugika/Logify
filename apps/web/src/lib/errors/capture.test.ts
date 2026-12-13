import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ ing: vi.fn() }))
vi.mock('./ingest', async (orig) => ({ ...(await orig<typeof import('./ingest')>()), ingestNormalized: m.ing }))

import { _enableCapture, _resetCaptureThrottle, captureServerError } from './capture'

beforeEach(() => { _enableCapture(true); _resetCaptureThrottle(); m.ing.mockReset().mockResolvedValue('ok') })

describe('captureServerError', () => {
  it('CAP-01 stores a normalized server error', async () => {
    await captureServerError(new TypeError('x is not a function'), { url: '/th/me', ctx: { source: 'instrumentation' } })
    expect(m.ing).toHaveBeenCalledTimes(1)
    expect(m.ing.mock.calls[0][0]).toMatchObject({ kind: 'server', name: 'TypeError', message: 'x is not a function', url: '/th/me' })
  })
  it('CAP-02 throttles the same fingerprint within 1s but not different ones', async () => {
    const e = new Error('same')
    await captureServerError(e); await captureServerError(e); await captureServerError(new Error('other'))
    expect(m.ing).toHaveBeenCalledTimes(2)
  })
  it('CAP-03 never throws (string / null / failing ingest)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.ing.mockRejectedValue(new Error('db'))
    await expect(captureServerError('plain string')).resolves.toBeUndefined()
    await expect(captureServerError(null)).resolves.toBeUndefined()
  })
  it('CAP-04 passes the kind through (action)', async () => {
    await captureServerError(new Error('a'), { kind: 'action' })
    expect(m.ing.mock.calls[0][0].kind).toBe('action')
  })
  it('CAP-05 is a no-op while disabled (the default under test)', async () => {
    _enableCapture(false)
    await captureServerError(new Error('quiet'))
    expect(m.ing).not.toHaveBeenCalled()
  })
})
