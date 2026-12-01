import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }))

import { SHARE_CODE_RE, resolveShareLink } from './share-links'

beforeEach(() => rpc.mockReset().mockResolvedValue({ data: null, error: null }))

describe('SHARE_CODE_RE', () => {
  it.each(['0123abcd', 'ffffffff', '00000000'])('UT-SL-01: accepts %s', (c) => expect(SHARE_CODE_RE.test(c)).toBe(true))
  it.each(['0123ABCD', '0123abc', '0123abcde', '0123abcg', '', ' 0123abcd', '0123abcd\n', '01 3abcd'])('UT-SL-02: rejects %j', (c) => {
    expect(SHARE_CODE_RE.test(c)).toBe(false)
  })
})

describe('resolveShareLink', () => {
  it.each([[undefined], [null], [123], [{}], [['0123abcd']]])('SEC-SL-10: non-string code %j never reaches the DB', async (c) => {
    expect(await resolveShareLink(c, 'slug')).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each(['ABCDEF12', "0123abc'", '0123abcd; drop', '0123abcd\n'])('SEC-SL-11: malformed code %j never reaches the DB', async (c) => {
    expect(await resolveShareLink(c, 'slug')).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('IT-SL-12: valid code calls resolve_share_link with code and slug', async () => {
    await resolveShareLink('0123abcd', 'my-slug')
    expect(rpc).toHaveBeenCalledWith('resolve_share_link', { p_code: '0123abcd', p_slug: 'my-slug' })
  })

  it('IT-SL-13: object row → {query, sig}', async () => {
    rpc.mockResolvedValue({ data: { query: 's=1&e=2', sig: 'abc' }, error: null })
    expect(await resolveShareLink('0123abcd', 's')).toEqual({ query: 's=1&e=2', sig: 'abc' })
  })

  it('IT-SL-14: array row uses the first element', async () => {
    rpc.mockResolvedValue({ data: [{ query: 'q', sig: null }, { query: 'other' }], error: null })
    expect(await resolveShareLink('0123abcd', 's')).toEqual({ query: 'q', sig: null })
  })

  it('IT-SL-15: missing sig becomes null', async () => {
    rpc.mockResolvedValue({ data: { query: 'q' }, error: null })
    expect((await resolveShareLink('0123abcd', 's'))?.sig).toBeNull()
  })

  it.each([[null], [[]], [{}], [{ query: '' }], [{ sig: 'x' }]])('IT-SL-16: no usable query (%j) → null', async (data) => {
    rpc.mockResolvedValue({ data, error: null })
    expect(await resolveShareLink('0123abcd', 's')).toBeNull()
  })

  it('IT-SL-17: RPC error → null even if data is present', async () => {
    rpc.mockResolvedValue({ data: { query: 'q' }, error: new Error('x') })
    expect(await resolveShareLink('0123abcd', 's')).toBeNull()
  })

  it('IT-SL-18: slug mismatch is decided by the DB (null row) → null', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    expect(await resolveShareLink('0123abcd', 'wrong-slug')).toBeNull()
  })
})
