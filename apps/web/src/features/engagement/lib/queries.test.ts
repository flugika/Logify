import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
const m = vi.hoisted(() => ({ rpc: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))

import { getViewerArticleState, getViewerFollows } from './queries'

const ID = '123e4567-e89b-12d3-a456-426614174000'
const NONE = { liked: false, saved: false, following: false }

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  m.createClient.mockReset().mockImplementation(async () => ({ rpc: m.rpc }))
})

describe('getViewerArticleState', () => {
  it('SEC-VQ-01: guest gets NONE and never creates a client (RPC is revoked from anon)', async () => {
    expect(await getViewerArticleState(ID, false)).toEqual(NONE)
    expect(m.createClient).not.toHaveBeenCalled()
  })

  it('IT-VQ-02: logged-in calls viewer_article_state with article id', async () => {
    await getViewerArticleState(ID, true)
    expect(m.rpc).toHaveBeenCalledWith('viewer_article_state', { p_article_id: ID })
  })

  it('IT-VQ-03: maps liked/saved/following flags', async () => {
    m.rpc.mockResolvedValue({ data: { liked: true, saved: false, following: true }, error: null })
    expect(await getViewerArticleState(ID, true)).toEqual({ liked: true, saved: false, following: true })
  })

  it('SEC-VQ-04: only strict boolean true counts ("true", 1 do not)', async () => {
    m.rpc.mockResolvedValue({ data: { liked: 'true', saved: 1, following: {} }, error: null })
    expect(await getViewerArticleState(ID, true)).toEqual(NONE)
  })

  it.each([[null], ['str'], [5], [[]], [{}]])('IT-VQ-05: payload %j → NONE', async (data) => {
    m.rpc.mockResolvedValue({ data, error: null })
    expect(await getViewerArticleState(ID, true)).toEqual(NONE)
  })

  it('IT-VQ-06: RPC error → NONE even if data says liked', async () => {
    m.rpc.mockResolvedValue({ data: { liked: true }, error: { message: 'x' } })
    expect(await getViewerArticleState(ID, true)).toEqual(NONE)
  })

  it('IT-VQ-07: throw (rpc or createClient) → NONE', async () => {
    m.rpc.mockRejectedValue(new Error('x'))
    expect(await getViewerArticleState(ID, true)).toEqual(NONE)
    m.createClient.mockRejectedValue(new Error('cookies'))
    expect(await getViewerArticleState(ID, true)).toEqual(NONE)
  })
})

describe('getViewerFollows', () => {
  it('SEC-VQ-10: guest → false, no client', async () => {
    expect(await getViewerFollows(ID, false)).toBe(false)
    expect(m.createClient).not.toHaveBeenCalled()
  })

  it('IT-VQ-11: calls viewer_follows with user id', async () => {
    await getViewerFollows(ID, true)
    expect(m.rpc).toHaveBeenCalledWith('viewer_follows', { p_user_id: ID })
  })

  it('IT-VQ-12: true only when data === true', async () => {
    m.rpc.mockResolvedValue({ data: true, error: null })
    expect(await getViewerFollows(ID, true)).toBe(true)
    for (const data of ['true', 1, {}, null, false]) {
      m.rpc.mockResolvedValue({ data, error: null })
      expect(await getViewerFollows(ID, true), String(data)).toBe(false)
    }
  })

  it('IT-VQ-13: error or throw → false', async () => {
    m.rpc.mockResolvedValue({ data: true, error: { message: 'x' } })
    expect(await getViewerFollows(ID, true)).toBe(false)
    m.rpc.mockRejectedValue(new Error('x'))
    expect(await getViewerFollows(ID, true)).toBe(false)
  })
})
