import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { _resetClientReporter, installGlobalHandlers, reportClientError, shouldIgnore } from './client'

const beacon = vi.fn()
const add = vi.fn()
const remove = vi.fn()

beforeEach(() => {
  _resetClientReporter()
  beacon.mockReset().mockReturnValue(true)
  add.mockReset(); remove.mockReset()
  vi.stubGlobal('window', { location: { pathname: '/th/x' }, innerWidth: 10, innerHeight: 20, addEventListener: add, removeEventListener: remove })
  vi.stubGlobal('document', { documentElement: { dataset: { theme: 'dark' } } })
  vi.stubGlobal('navigator', { sendBeacon: beacon })
})
afterEach(() => vi.unstubAllGlobals())

const body = async () => JSON.parse(await (beacon.mock.calls[0][1] as Blob).text())

describe('reportClientError', () => {
  it('CLI-01 sends a beacon with path, viewport and theme (never the query string)', async () => {
    reportClientError(new TypeError('boom'), { source: 'boundary' })
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon.mock.calls[0][0]).toBe('/api/errors')
    expect(await body()).toMatchObject({ name: 'TypeError', message: 'boom', url: '/th/x', ctx: { viewport: '10x20', theme: 'dark', source: 'boundary' } })
  })
  it('CLI-02 dedupes the same error and caps reports per page load', () => {
    const e = new Error('same')
    reportClientError(e); reportClientError(e)
    expect(beacon).toHaveBeenCalledTimes(1)
    for (let i = 0; i < 10; i++) reportClientError(new Error(`e${i}`))
    expect(beacon).toHaveBeenCalledTimes(5)
  })
  it('CLI-03 ignores noise and extension errors', () => {
    expect(shouldIgnore({ name: 'Error', message: 'ResizeObserver loop limit exceeded' })).toBe(true)
    expect(shouldIgnore({ name: 'AbortError', message: 'x' })).toBe(true)
    expect(shouldIgnore({ name: 'Error', message: 'x', stack: 'at a (chrome-extension://abc/x.js:1:1)' })).toBe(true)
    expect(shouldIgnore({ name: 'Error', message: 'real' })).toBe(false)
    reportClientError('Script error.')
    expect(beacon).not.toHaveBeenCalled()
  })
  it('CLI-04 falls back to fetch when sendBeacon refuses; never throws', () => {
    const f = vi.fn().mockResolvedValue({})
    vi.stubGlobal('fetch', f)
    beacon.mockReturnValue(false)
    reportClientError(new Error('fb'))
    expect(f).toHaveBeenCalledWith('/api/errors', expect.objectContaining({ method: 'POST', keepalive: true }))
    f.mockImplementation(() => { throw new Error('x') })
    expect(() => reportClientError(new Error('fb2'))).not.toThrow()
  })
})

describe('installGlobalHandlers', () => {
  it('CLI-10 registers error + unhandledrejection and cleans up', () => {
    const off = installGlobalHandlers()
    expect(add.mock.calls.map((c) => c[0]).sort()).toEqual(['error', 'unhandledrejection'])
    const onErr = add.mock.calls.find((c) => c[0] === 'error')![1]
    onErr({ error: new Error('win'), message: 'win' })
    expect(beacon).toHaveBeenCalledTimes(1)
    off()
    expect(remove).toHaveBeenCalledTimes(2)
  })
})
