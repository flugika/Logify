import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))

import { setFollow, setLike, setSave } from './actions'

const ID = '123e4567-e89b-12d3-a456-426614174000'
const OK = { ok: true, on: true, count: 5 }
const ERR = { ok: false, code: 'error' }

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: OK, error: null })
  m.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
  m.createClient.mockReset().mockImplementation(async () => ({ rpc: m.rpc, auth: { getUser: m.getUser } }))
})

const cases = [
  ['setLike', setLike, 'set_article_like', 'p_article_id'],
  ['setSave', setSave, 'set_article_save', 'p_article_id'],
  ['setFollow', setFollow, 'set_follow', 'p_user_id'],
] as const

describe.each(cases)('%s', (_name, fn, rpcName, idKey) => {
  it('IT-ENG-01: calls the right RPC with the desired state (not a toggle)', async () => {
    await fn(ID, true)
    expect(m.rpc).toHaveBeenLastCalledWith(rpcName, { [idKey]: ID, p_on: true })
    await fn(ID, false)
    expect(m.rpc).toHaveBeenLastCalledWith(rpcName, { [idKey]: ID, p_on: false })
  })

  it('IT-ENG-02: success is passed through as {ok,on,count} only', async () => {
    m.rpc.mockResolvedValue({ data: { ...OK, leaked: 'secret' }, error: null })
    expect(await fn(ID, true)).toEqual(OK)
  })

  it.each(['', 'nope', '123e4567-e89b-12d3-a456-42661417400', `${ID}0`, `${ID}\n`, ` ${ID}`, "'; drop table x;--", '-'.repeat(36)])('SEC-ENG-03: invalid id %j rejected without touching the DB', async (id) => {
    expect(await fn(id, true)).toEqual(ERR)
    expect(m.createClient).not.toHaveBeenCalled()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('UT-ENG-04: uppercase UUID is accepted', async () => {
    expect(await fn(ID.toUpperCase(), true)).toEqual(OK)
  })

  it.each([['true'], [1], [0], [null], [undefined], [{}]])('SEC-ENG-05: non-boolean "on" %j rejected', async (on) => {
    expect(await fn(ID, on as never)).toEqual(ERR)
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it.each(['login', 'not_found', 'rate_limited', 'self', 'error'])('IT-ENG-06: DB code %s is passed through', async (code) => {
    m.rpc.mockResolvedValue({ data: { ok: false, code }, error: null })
    expect(await fn(ID, true)).toEqual({ ok: false, code })
  })

  it.each(['admin', 'constructor', '__proto__', '', 5, null])('SEC-ENG-07: unknown code %j collapses to "error"', async (code) => {
    m.rpc.mockResolvedValue({ data: { ok: false, code }, error: null })
    expect(await fn(ID, true)).toEqual(ERR)
  })

  it.each([
    ['null', null], ['string', 'ok'], ['number', 1], ['array', []], ['empty object', {}],
    ['ok but on is string', { ok: true, on: 'true', count: 1 }],
    ['ok but count is string', { ok: true, on: true, count: '1' }],
    ['ok but missing count', { ok: true, on: true }],
    ['ok:"true" (truthy string)', { ok: 'true', on: true, count: 1 }],
  ])('IT-ENG-08: malformed RPC payload (%s) → error', async (_n, data) => {
    m.rpc.mockResolvedValue({ data, error: null })
    expect(await fn(ID, true)).toEqual(ERR)
  })

  it('IT-ENG-09: failure payload with stray on/count only returns the code', async () => {
    m.rpc.mockResolvedValue({ data: { ok: false, code: 'self', on: true, count: 3 }, error: null })
    expect(await fn(ID, true)).toEqual({ ok: false, code: 'self' })
  })

  it('IT-ENG-10: RPC error → error even if data looks valid', async () => {
    m.rpc.mockResolvedValue({ data: OK, error: { message: 'x' } })
    expect(await fn(ID, true)).toEqual(ERR)
  })

  it('IT-ENG-11: RPC rejection / createClient throwing never escapes the action', async () => {
    m.rpc.mockRejectedValue(new Error('net'))
    expect(await fn(ID, true)).toEqual(ERR)
    m.createClient.mockRejectedValue(new Error('cookies'))
    expect(await fn(ID, true)).toEqual(ERR)
  })

  it('IT-ENG-12: server state wins — returned "on" may differ from requested (UI must render the returned one)', async () => {
    m.rpc.mockResolvedValue({ data: { ok: true, on: false, count: 9 }, error: null })
    expect(await fn(ID, true)).toEqual({ ok: true, on: false, count: 9 })
  })

  it('IT-ENG-13: repeated identical calls send identical args (idempotent request)', async () => {
    await fn(ID, true)
    await fn(ID, true)
    expect(m.rpc.mock.calls[0]).toEqual(m.rpc.mock.calls[1])
  })

  it('IT-ENG-14: guest receives code "login" from DB and it is preserved', async () => {
    m.rpc.mockResolvedValue({ data: { ok: false, code: 'login' }, error: null })
    expect(await fn(ID, true)).toEqual({ ok: false, code: 'login' })
  })

  // F-NEW-24 (P3): ข้อผิดพลาดจาก RPC/เครือข่ายถูกกลืนเงียบ ไม่มี console.error (ต่างจาก share/view-stats ที่ log) → debug ใน production ไม่ได้
  it.fails('OBS-ENG-15: RPC failures are logged', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
    m.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await fn(ID, true)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('SEC-ENG-16: no signed-in user -> login, and the RPC is never called', async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: null })
    expect(await fn(ID, true)).toEqual({ ok: false, code: 'login' })
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('SEC-ENG-17: getUser failing (auth service down) -> error, no RPC', async () => {
    m.getUser.mockRejectedValue(new Error('auth down'))
    expect(await fn(ID, true)).toEqual(ERR)
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
