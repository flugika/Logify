import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ uid: vi.fn(), createClient: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))

import { MAX_BOOK_LINKS, MAX_BOOKS_PER_USER } from './shops'
import { createBook, deleteBook, requestBookDomain, updateBook, type BookInput } from './actions'

const BASE = 'http://127.0.0.1:54321'
const UID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const BID = '33333333-3333-4333-8333-333333333333'
const cover = (name = 'c.webp', uid = UID) => `${BASE}/storage/v1/object/public/book-covers/${uid}/${name}`
const input = (o: Partial<BookInput> = {}): BookInput => ({ title: 'หนังสือ', blurb: '', price: '', coverUrl: '', links: [], ...o })
const link = (o = {}) => ({ label: 'Amazon', url: 'amazon.com/dp/1', price: '', ...o })

type Call = [string, unknown[]]
function chain(result: unknown, calls: Call[]) {
  const c: unknown = new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' ? (r: (v: unknown) => unknown) => Promise.resolve(result).then(r) : (...a: unknown[]) => (calls.push([String(p), a]), c)),
  })
  return c
}
let results: unknown[]; let calls: Call[][]
const arg = (i: number, method: string) => calls[i].find(([n]) => n === method)?.[1]
const eqs = (i: number) => calls[i].filter(([n]) => n === 'eq').map(([, a]) => a)

beforeEach(() => {
  results = []; calls = []
  m.uid.mockReset().mockResolvedValue(UID)
  m.from.mockReset().mockImplementation(() => { const c: Call[] = []; calls.push(c); return chain(results.shift() ?? { data: null, error: null }, c) })
  m.createClient.mockReset().mockImplementation(async () => ({ from: m.from }))
  process.env.NEXT_PUBLIC_SUPABASE_URL = BASE
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('createBook — validation', () => {
  it('SEC-BK-01: guest → login, nothing else touched', async () => {
    m.uid.mockResolvedValue(null)
    expect(await createBook(input())).toEqual({ ok: false, error: 'login' })
    expect(m.createClient).not.toHaveBeenCalled()
  })
  it('UT-BK-02: title required (trimmed) and ≤150', async () => {
    expect(await createBook(input({ title: '   ' }))).toMatchObject({ ok: false, error: 'title' })
    expect(await createBook(input({ title: 'x'.repeat(151) }))).toMatchObject({ ok: false, error: 'title' })
    results = [{ count: 0 }, { data: { id: BID }, error: null }]
    expect((await createBook(input({ title: 'x'.repeat(150) }))).ok).toBe(true)
  })
  it('UT-BK-03: blurb ≤1000', async () => {
    expect(await createBook(input({ blurb: 'x'.repeat(1001) }))).toMatchObject({ error: 'blurb' })
  })
  it.each([['abc'], ['-1'], ['100001'], ['1.2.3']])('UT-BK-04: price %j → price error', async (price) => {
    expect(await createBook(input({ price }))).toMatchObject({ ok: false, error: 'price' })
  })
  it('SEC-BK-05: cover must be a file in the caller’s own book-covers folder', async () => {
    for (const bad of [cover('c.webp', OTHER), 'https://evil.com/c.webp', cover('c.gif'), cover('c.svg'), cover('../x.png'), cover('a/b.png'), cover('.webp'), cover('c.webp?x=1'), cover('c.png/'), `${BASE}/storage/v1/object/public/profile-images/${UID}/c.png`])
      expect(await createBook(input({ coverUrl: bad })), bad).toMatchObject({ ok: false, error: 'cover' })
    expect(m.createClient).not.toHaveBeenCalled()
  })
  it('UT-BK-06: valid covers (webp/jpg/jpeg/png, case-insensitive) pass', async () => {
    for (const n of ['c.webp', 'c.jpg', 'c.JPEG', 'my-cover_1.png']) {
      results = [{ count: 0 }, { data: { id: BID }, error: null }]
      expect((await createBook(input({ coverUrl: cover(n) }))).ok, n).toBe(true)
    }
  })
  // F-NEW-33 (P3): ไม่มี guard ว่า env ตั้งแล้ว — ถ้า NEXT_PUBLIC_SUPABASE_URL หาย prefix กลายเป็น "undefined/storage/..." และ URL ปลอมรูปแบบนั้นผ่านได้ (profile/queries.ts fail closed ถูกแล้ว)
  it.fails('SEC-BK-07: fails closed when NEXT_PUBLIC_SUPABASE_URL is unset', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    const forged = `undefined/storage/v1/object/public/book-covers/${UID}/c.webp`
    expect(await createBook(input({ coverUrl: forged }))).toMatchObject({ ok: false, error: 'cover' })
  })
})

describe('createBook — links', () => {
  const ok = async (links: BookInput['links']) => { results = [{ count: 0 }, { data: { id: BID }, error: null }]; return createBook(input({ links })) }

  it('UT-BK-10: more than MAX_BOOK_LINKS non-empty rows → links', async () => {
    const six = Array.from({ length: MAX_BOOK_LINKS + 1 }, () => link())
    expect(await createBook(input({ links: six }))).toMatchObject({ error: 'links' })
    expect((await ok(Array.from({ length: MAX_BOOK_LINKS }, () => link()))).ok).toBe(true)
  })
  it('UT-BK-11: fully empty rows are skipped and do not count toward the cap', async () => {
    const rows = [...Array.from({ length: 4 }, () => link()), ...Array.from({ length: 5 }, () => ({ label: ' ', url: '', price: '' }))]
    expect((await ok(rows)).ok).toBe(true)
    const inserted = (arg(1, 'insert') as [{ buy_links: unknown[] }])[0]
    expect(inserted.buy_links).toHaveLength(4)
  })
  it('SEC-BK-12: bad URL → link_url with 1-based row detail; non-http schemes rejected', async () => {
    expect(await createBook(input({ links: [link(), link({ url: 'javascript:alert(1)' })] }))).toEqual({ ok: false, error: 'link_url', detail: '2' })
    expect(await createBook(input({ links: [link({ url: 'ftp://a.com' })] }))).toMatchObject({ error: 'link_url', detail: '1' })
  })
  it('UT-BK-13: URL without label → links (row detail); bad price → price (row detail)', async () => {
    expect(await createBook(input({ links: [link({ label: '' })] }))).toEqual({ ok: false, error: 'links', detail: '1' })
    expect(await createBook(input({ links: [link(), link({ price: 'abc' })] }))).toEqual({ ok: false, error: 'price', detail: '2' })
  })
  it('UT-BK-14: links are normalized (https), label cut to 30, price parsed; non-array links treated as empty', async () => {
    await ok([link({ label: 'L'.repeat(40), url: 'http://Amazon.com/dp/9', price: '1,249.50' })])
    const row = (arg(1, 'insert') as [{ buy_links: { label: string; url: string; price: number | null }[] }])[0].buy_links[0]
    expect(row).toEqual({ label: 'L'.repeat(30), url: 'https://amazon.com/dp/9', price: 1249.5 })
    expect((await ok('nope' as never)).ok).toBe(true)
  })
  it('UT-BK-15: hostile field types are coerced, never crash', async () => {
    expect(await createBook({ title: 5, blurb: null, price: undefined, coverUrl: null, links: [null, { url: {} }] } as never)).toMatchObject({ ok: false })
  })
})

describe('createBook — persistence', () => {
  it('SEC-BK-20: inserts owner_id from the session, never from input', async () => {
    results = [{ count: 0 }, { data: { id: BID }, error: null }]
    await createBook({ ...input(), owner_id: OTHER, status: 'active' } as never)
    const row = (arg(1, 'insert') as [Record<string, unknown>])[0]
    expect(row.owner_id).toBe(UID)
    expect(Object.keys(row).sort()).toEqual(['blurb', 'buy_links', 'cover_path', 'owner_id', 'price_thb', 'title'])
  })
  it('UT-BK-21: empty blurb → null; empty cover → null; empty price → null', async () => {
    results = [{ count: 0 }, { data: { id: BID }, error: null }]
    await createBook(input())
    expect(arg(1, 'insert')).toEqual([{ owner_id: UID, title: 'หนังสือ', blurb: null, price_thb: null, cover_path: null, buy_links: [] }])
  })
  it('UT-BK-22: per-user cap — 29 allowed, 30 rejected with detail', async () => {
    results = [{ count: MAX_BOOKS_PER_USER - 1 }, { data: { id: BID }, error: null }]
    expect((await createBook(input())).ok).toBe(true)
    results = [{ count: MAX_BOOKS_PER_USER }]
    expect(await createBook(input())).toEqual({ ok: false, error: 'limit', detail: String(MAX_BOOKS_PER_USER) })
  })
  it('SEC-BK-23: cap counts only the caller’s own books', async () => {
    results = [{ count: 0 }, { data: { id: BID }, error: null }]
    await createBook(input())
    expect(eqs(0)).toContainEqual(['owner_id', UID])
  })
  it('IT-BK-24: DB error mapping — domain (with detail), invalid_link, 42501→login, other→save+log', async () => {
    const err = (e: object) => { results = [{ count: 0 }, { data: null, error: e }] }
    err({ message: 'link_domain_not_allowed', details: 'evil.com' })
    expect(await createBook(input())).toEqual({ ok: false, error: 'domain', detail: 'evil.com' })
    err({ message: 'invalid_link' })
    expect(await createBook(input())).toMatchObject({ error: 'link_url' })
    err({ code: '42501', message: 'rls' })
    expect(await createBook(input())).toMatchObject({ error: 'login' })
    err({ code: 'XX', message: 'boom' })
    expect(await createBook(input())).toMatchObject({ error: 'save' })
    expect(console.error).toHaveBeenCalled()
  })
  it('IT-BK-25: success returns the new id', async () => {
    results = [{ count: 0 }, { data: { id: BID }, error: null }]
    expect(await createBook(input())).toEqual({ ok: true, id: BID })
  })
})

describe('updateBook', () => {
  it('SEC-UB-01: non-UUID id → not_found before auth or DB', async () => {
    expect(await updateBook('1; drop', input())).toMatchObject({ error: 'not_found' })
    expect(m.uid).not.toHaveBeenCalled()
  })
  it('SEC-UB-02: guest → login; invalid fields → same errors as create', async () => {
    m.uid.mockResolvedValue(null)
    expect(await updateBook(BID, input())).toMatchObject({ error: 'login' })
    m.uid.mockResolvedValue(UID)
    expect(await updateBook(BID, input({ title: '' }))).toMatchObject({ error: 'title' })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('SEC-UB-03: update is scoped to id AND owner_id (cannot edit others’ books)', async () => {
    results = [{ data: { id: BID }, error: null }]
    expect(await updateBook(BID, input())).toEqual({ ok: true, id: BID })
    expect(eqs(0)).toEqual([['id', BID], ['owner_id', UID]])
  })
  it('IT-UB-04: no matching row → not_found; DB error mapped', async () => {
    results = [{ data: null, error: null }]
    expect(await updateBook(BID, input())).toMatchObject({ error: 'not_found' })
    results = [{ data: null, error: { message: 'link_domain_not_allowed', details: 'x.com' } }]
    expect(await updateBook(BID, input())).toMatchObject({ error: 'domain', detail: 'x.com' })
  })
  it('SEC-UB-05: payload cannot change owner_id', async () => {
    results = [{ data: { id: BID }, error: null }]
    await updateBook(BID, { ...input(), owner_id: OTHER } as never)
    expect('owner_id' in (arg(0, 'update') as [Record<string, unknown>])[0]).toBe(false)
  })
})

describe('deleteBook', () => {
  it('SEC-DB-01: bad id / guest → ok:false without DB', async () => {
    expect(await deleteBook('x')).toEqual({ ok: false })
    m.uid.mockResolvedValue(null)
    expect(await deleteBook(BID)).toEqual({ ok: false })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('SEC-DB-02: scoped to owner; ok only if a row was actually deleted', async () => {
    results = [{ data: [{ id: BID }], error: null }]
    expect(await deleteBook(BID)).toEqual({ ok: true })
    expect(eqs(0)).toEqual([['id', BID], ['owner_id', UID]])
    results = [{ data: [], error: null }]
    expect(await deleteBook(BID)).toEqual({ ok: false })
    results = [{ data: null, error: null }]
    expect(await deleteBook(BID)).toEqual({ ok: false })
  })
  it('IT-DB-03: DB error → ok:false and logged', async () => {
    results = [{ data: null, error: { message: 'x' } }]
    expect(await deleteBook(BID)).toEqual({ ok: false })
    expect(console.error).toHaveBeenCalled()
  })
})

describe('requestBookDomain', () => {
  it('SEC-RD-01: guest → login', async () => {
    m.uid.mockResolvedValue(null)
    expect(await requestBookDomain('https://shop.com')).toEqual({ ok: false, error: 'login' })
  })
  it.each([[''], ['javascript:alert(1)'], ['localhost'], ['https://localhost/x'], ['https://user@shop.com'], ['a..b.com'], ['-shop.com'], ['shop-.com'], ['https://sh op.com']])('SEC-RD-02: %j → invalid, nothing inserted', async (u) => {
    expect(await requestBookDomain(u)).toEqual({ ok: false, error: 'invalid' })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('IT-RD-03: inserts requester, host without www, normalized url cut to 500', async () => {
    results = [{ error: null }]
    expect(await requestBookDomain('http://WWW.Shop.com/path')).toEqual({ ok: true })
    expect(arg(0, 'insert')).toEqual([{ requested_by: UID, domain: 'shop.com', url: 'https://www.shop.com/path' }])
  })
  it('IT-RD-04: duplicate (23505) counts as success; rate_limited → rate; other → fail+log', async () => {
    results = [{ error: { code: '23505', message: 'dup' } }]
    expect(await requestBookDomain('https://shop.com')).toEqual({ ok: true })
    results = [{ error: { message: 'rate_limited' } }]
    expect(await requestBookDomain('https://shop.com')).toEqual({ ok: false, error: 'rate' })
    results = [{ error: { message: 'boom' } }]
    expect(await requestBookDomain('https://shop.com')).toEqual({ ok: false, error: 'fail' })
    expect(console.error).toHaveBeenCalledTimes(1)
  })
  // F-NEW-34 (P3): IP address ผ่าน regex ชื่อโดเมน → เข้าคิวแอดมินเป็น "ร้าน" (เช่น 127.0.0.1) ควรตัดตั้งแต่ต้น
  it.fails('SEC-RD-05: IP-address hosts are rejected', async () => {
    results = [{ error: null }]
    expect(await requestBookDomain('https://127.0.0.1/shop')).toEqual({ ok: false, error: 'invalid' })
  })
})
