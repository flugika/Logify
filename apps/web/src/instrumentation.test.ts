import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const m = vi.hoisted(() => ({ node: vi.fn(), cap: vi.fn() }))
vi.mock('./instrumentation-node', async (orig) => ({ ...(await orig<typeof import('./instrumentation-node')>()), reportRequestError: m.node }))
vi.mock('@/lib/errors/capture', () => ({ captureServerError: m.cap }))

import { onRequestError, register } from './instrumentation'
import { reportRequestError } from './instrumentation-node'

const req = { path: '/th/me', method: 'GET' }

beforeEach(() => { m.node.mockReset().mockResolvedValue(undefined); m.cap.mockReset().mockResolvedValue(undefined) })
afterEach(() => vi.unstubAllEnvs())

describe('instrumentation.ts', () => {
  it('INSTR-01 register is a no-op', async () => { await expect(register()).resolves.toBeUndefined() })
  it('INSTR-02 nodejs runtime hands the error to the node module; any other runtime does nothing', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    const e = new Error('x')
    await onRequestError(e, req, { routeType: 'render' })
    expect(m.node).toHaveBeenCalledWith(e, req, { routeType: 'render' })
    m.node.mockClear()
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    await onRequestError(e, req, {})
    vi.stubEnv('NEXT_RUNTIME', '')
    await onRequestError(e, req, {})
    expect(m.node).not.toHaveBeenCalled()
  })
})

describe('instrumentation-node reportRequestError', () => {
  const real = async (e: unknown, ctx: Parameters<typeof reportRequestError>[2]) => {
    const mod = await vi.importActual<typeof import('./instrumentation-node')>('./instrumentation-node')
    return mod.reportRequestError(e, req, ctx)
  }
  void reportRequestError
  it.each([['action', 'action'], ['route', 'api'], ['render', 'server'], [undefined, 'server']])('INSTR-10 routeType %s -> kind %s', async (rt, kind) => {
    await real(new Error('boom'), { routeType: rt, routePath: '/[locale]/me', renderSource: 'react-server-components' })
    expect(m.cap).toHaveBeenCalledTimes(1)
    expect(m.cap.mock.calls[0][1]).toEqual({
      kind, url: '/th/me',
      ctx: { source: 'instrumentation', route: '/[locale]/me', routeType: rt, renderSource: 'react-server-components', method: 'GET', digest: undefined },
    })
  })
  it('INSTR-11 NEXT_* digests (notFound / redirect) are not errors; other digests are passed along', async () => {
    await real(Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' }), {})
    await real(Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/x' }), {})
    expect(m.cap).not.toHaveBeenCalled()
    await real(Object.assign(new Error('real'), { digest: '12345' }), { routeType: 'render' })
    expect((m.cap.mock.calls[0][1] as { ctx: { digest?: string } }).ctx.digest).toBe('12345')
  })
})
