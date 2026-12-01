import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
const m = vi.hoisted(() => ({ uid: vi.fn(), createClient: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))

import { getBook, getBookShops, getBooksByUser, getBooksOfArticle, getMyBookRows, getMyBooks } from './queries'

const UID = '11111111-1111-4111-8111-111111111111'
const BID = '33333333-3333-4333-8333-333333333333'

type Call = [string, unknown[]]
function chain(result: unknown, calls: Call[]) {
  const c: unknown = new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' ? (r: (v: unknown) => unknown) => Promise.resolve(result).then(r) : (...a: unknown[]) => (calls.push([String(p), a]), c)),
  })
  return c
}
let result: unknown; let calls: Call[]
const called = (name: string, ...a: unknown[]) => calls.some(([n, x]) => n === name && JSON.stringify(x) === JSON.stringify(a))

const row = (o: Record<string, unknown> = {}) => ({
  id: BID, owner_id: UID, title: 'T', cover_path: 'c.webp', blurb: 'b', price_thb: '249.5',
  buy_links: [{ label: 'A', url: 'https://a.com', price: 100 }], owner: { username: 'mali', pen_name: 'Mali', avatar_path: 'av' }, ...o,
})

beforeEach(() => {
  result = { data: null, error: null }; calls = []
  m.uid.mockReset().mockResolvedValue(UID)
  m.from.mockReset().mockImplementation(() => chain(result, calls))
  m.createClient.mockReset().mockImplementation(async () => ({ from: m.from }))
})

describe('getBook', () => {
  it.each([[null], [''], ['nope'], [`${BID}0`]])('SEC-BQ-01: invalid id %j → null with no DB access', async (id) => {
    expect(await getBook(id)).toBeNull()
    expect(m.createClient).not.toHaveBeenCalled()
  })
  it('IT-BQ-02: maps row → Book (price coerced to number, owner flattened)', async () => {
    result = { data: row(), error: null }
    expect(await getBook(BID)).toEqual({
      id: BID, owner_id: UID, title: 'T', author_username: 'mali', author_name: 'Mali', author_avatar: 'av',
      cover_path: 'c.webp', blurb: 'b', price_thb: 249.5, buy_links: [{ label: 'A', url: 'https://a.com', price: 100 }],
    })
    expect(called('eq', 'id', BID)).toBe(true)
  })
  it('IT-BQ-03: missing owner/optional columns get safe defaults', async () => {
    result = { data: row({ owner: null, cover_path: undefined, blurb: undefined, price_thb: null }), error: null }
    expect(await getBook(BID)).toMatchObject({ author_username: '', author_name: '', author_avatar: null, cover_path: null, blurb: null, price_thb: null })
  })
  it('IT-BQ-04: pen_name falls back to username', async () => {
    result = { data: row({ owner: { username: 'mali', pen_name: null, avatar_path: null } }), error: null }
    expect((await getBook(BID))?.author_name).toBe('mali')
  })
  it('SEC-BQ-05: malformed buy_links entries are dropped; non-array → []; non-number price → null', async () => {
    result = { data: row({ buy_links: [{ label: 'ok', url: 'https://a.com', price: 'x' }, { label: 1, url: 'https://a.com' }, { url: 'https://a.com' }, null, 'str', { label: 'n', url: 5 }] }), error: null }
    expect((await getBook(BID))?.buy_links).toEqual([{ label: 'ok', url: 'https://a.com', price: null }])
    result = { data: row({ buy_links: { label: 'x' } }), error: null }
    expect((await getBook(BID))?.buy_links).toEqual([])
  })
  it('IT-BQ-06: not found → null; DB error → throws', async () => {
    expect(await getBook(BID)).toBeNull()
    result = { data: null, error: new Error('db') }
    await expect(getBook(BID)).rejects.toThrow('db')
  })
})

describe('getBookShops', () => {
  it('IT-BQ-10: active shops ordered by sort_order; null → []; error throws', async () => {
    result = { data: [{ domain: 'a.com', label: 'A' }], error: null }
    expect(await getBookShops()).toEqual([{ domain: 'a.com', label: 'A' }])
    expect(called('eq', 'is_active', true)).toBe(true)
    expect(called('order', 'sort_order')).toBe(true)
    result = { data: null, error: null }
    expect(await getBookShops()).toEqual([])
    result = { data: null, error: new Error('x') }
    await expect(getBookShops()).rejects.toThrow('x')
  })
})

describe('getMyBooks / getMyBookRows', () => {
  it('SEC-BQ-20: guests get [] without any query', async () => {
    m.uid.mockResolvedValue(null)
    expect(await getMyBooks()).toEqual([])
    expect(await getMyBookRows()).toEqual([])
    expect(m.createClient).not.toHaveBeenCalled()
  })
  it('IT-BQ-21: getMyBooks lists only own active books, newest first', async () => {
    result = { data: [{ id: 'a', title: 't', cover_path: null }], error: null }
    expect(await getMyBooks()).toEqual([{ id: 'a', title: 't', cover_path: null }])
    expect(called('eq', 'owner_id', UID)).toBe(true)
    expect(called('eq', 'status', 'active')).toBe(true)
    expect(called('order', 'created_at', { ascending: false })).toBe(true)
  })
  it('IT-BQ-22: getMyBookRows includes hidden books and counts only valid links', async () => {
    result = { data: [row({ status: 'hidden', buy_links: [{ label: 'a', url: 'u' }, { bad: 1 }], price_thb: null })], error: null }
    const [r] = await getMyBookRows()
    expect(r).toEqual({ id: BID, title: 'T', cover_path: 'c.webp', status: 'hidden', price_thb: null, link_count: 1 })
    expect(called('eq', 'status', 'active')).toBe(false)
    expect(called('eq', 'owner_id', UID)).toBe(true)
  })
  it('IT-BQ-23: errors throw; null data → []', async () => {
    result = { data: null, error: new Error('x') }
    await expect(getMyBooks()).rejects.toThrow('x')
    await expect(getMyBookRows()).rejects.toThrow('x')
    result = { data: null, error: null }
    expect(await getMyBooks()).toEqual([]); expect(await getMyBookRows()).toEqual([])
  })
})

describe('getBooksByUser / getBooksOfArticle', () => {
  it('IT-BQ-30: profile shelf — filtered by owner username and active status', async () => {
    result = { data: [row()], error: null }
    expect(await getBooksByUser('mali')).toHaveLength(1)
    expect(called('eq', 'owner.username', 'mali')).toBe(true)
    expect(called('eq', 'status', 'active')).toBe(true)
  })
  it('SEC-BQ-31: username goes through a bound filter, not string-built SQL', async () => {
    await getBooksByUser(`x' or '1'='1`)
    expect(called('eq', 'owner.username', `x' or '1'='1`)).toBe(true)
  })
  it('IT-BQ-32: article books — only active books, ordered by position, null books dropped', async () => {
    result = { data: [{ position: 1, book: row() }, { position: 2, book: null }], error: null }
    const r = await getBooksOfArticle('art-1')
    expect(r).toHaveLength(1)
    expect(called('eq', 'article_id', 'art-1')).toBe(true)
    expect(called('eq', 'book.status', 'active')).toBe(true)
    expect(called('order', 'position')).toBe(true)
  })
  it('IT-BQ-33: errors throw; null data → []', async () => {
    result = { data: null, error: new Error('x') }
    await expect(getBooksByUser('a')).rejects.toThrow('x')
    await expect(getBooksOfArticle('a')).rejects.toThrow('x')
    result = { data: null, error: null }
    expect(await getBooksByUser('a')).toEqual([]); expect(await getBooksOfArticle('a')).toEqual([])
  })
})
