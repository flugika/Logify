import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  sbRpc: vi.fn(), sbFrom: vi.fn(), adminRpc: vi.fn(), uid: vi.fn(), getArticle: vi.fn(),
  ent: vi.fn(), sign: vi.fn(), actor: vi.fn(), rate: vi.fn(),
  parseOptions: vi.fn(), plusUsed: vi.fn(), anyPlus: vi.fn(), ogQuery: vi.fn(), styleFromQuery: vi.fn(), styleQuery: vi.fn(),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.sbRpc, from: m.sbFrom }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.adminRpc }) }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))
vi.mock('@/lib/data', () => ({ getArticle: m.getArticle }))
vi.mock('@/lib/entitlements', () => ({ featureFromDbError: (s?: string) => (s?.startsWith('feature_required:') ? s.slice(17) : null) }))
vi.mock('./share-entitlement', () => ({ getShareEntitlements: m.ent }))
vi.mock('./share-sign', () => ({ signCard: m.sign }))
vi.mock('./share-actor', () => ({ actorKey: m.actor, rateHit: m.rate }))
vi.mock('./share-options', () => ({
  parseOptions: m.parseOptions, plusUsed: m.plusUsed, anyPlus: m.anyPlus, ogQuery: m.ogQuery,
  styleFromQuery: m.styleFromQuery, styleQuery: m.styleQuery,
}))

import {
  createShareLink, deleteSharePreset, getShareStats, listSharePresets, saveSharePreset, trackShare,
} from './share-actions'

const UUID = '123e4567-e89b-12d3-a456-426614174000'
const NO_USE = { customBg: false, layouts: false, multi: false }
const NO_ENT = { customBg: false, multi: false, layouts: false, hd: false, presets: false }

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset())
  m.uid.mockResolvedValue('user-1')
  m.actor.mockResolvedValue('u:user-1')
  m.rate.mockResolvedValue(0)
  m.ent.mockResolvedValue(NO_ENT)
  m.adminRpc.mockResolvedValue({ data: null, error: null })
  m.sbRpc.mockResolvedValue({ data: null, error: null })
  m.getArticle.mockResolvedValue({ id: UUID })
  m.parseOptions.mockReturnValue({ s: 0, e: 1 })
  m.plusUsed.mockReturnValue(NO_USE)
  m.anyPlus.mockReturnValue(false)
  m.ogQuery.mockReturnValue('s=0&e=1')
  m.styleFromQuery.mockReturnValue({ style: 'x' })
  m.styleQuery.mockReturnValue('clean-q')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('trackShare', () => {
  it.each([['nope'], [''], ['123e4567-e89b-12d3-a456-42661417400'], [`${UUID}0`], [`'; drop table x;--`], [123 as never]])('SEC-SA-01: invalid article id %j rejected before any I/O', async (id) => {
    expect(await trackShare(id as string, 'link')).toEqual({ ok: false })
    expect(m.rate).not.toHaveBeenCalled()
    expect(m.adminRpc).not.toHaveBeenCalled()
  })

  it.each([['hack'], ['__proto__'], ['LINK'], ['']])('SEC-SA-02: invalid action %j rejected', async (a) => {
    expect(await trackShare(UUID, a as never)).toEqual({ ok: false })
    expect(m.adminRpc).not.toHaveBeenCalled()
  })

  it('SEC-SA-03: rate-limited → ok:false silently, nothing written', async () => {
    m.rate.mockResolvedValue(30)
    expect(await trackShare(UUID, 'download')).toEqual({ ok: false })
    expect(m.rate).toHaveBeenCalledWith('track', 'u:user-1')
    expect(m.adminRpc).not.toHaveBeenCalled()
  })

  it('IT-SA-04: calls record_share_svc with user, article, action, actor, meta', async () => {
    await trackShare(UUID, 'card_share', { kind: 'square', layout: 'quote' })
    expect(m.adminRpc).toHaveBeenCalledWith('record_share_svc', {
      p_user: 'user-1', p_article_id: UUID, p_action: 'card_share', p_actor: 'u:user-1', p_meta: { kind: 'square', layout: 'quote' },
    })
  })

  it('SEC-SA-05: meta values outside whitelist are dropped; extra keys ignored', async () => {
    await trackShare(UUID, 'link', { kind: 'huge', layout: '<script>', evil: 'x' } as never)
    expect(m.adminRpc.mock.calls[0][1].p_meta).toEqual({})
  })

  it('SEC-SA-06: prototype-pollution style meta cannot smuggle keys', async () => {
    await trackShare(UUID, 'link', JSON.parse('{"__proto__":{"admin":true},"kind":"p45"}'))
    expect(m.adminRpc.mock.calls[0][1].p_meta).toEqual({ kind: 'p45' })
    expect(({} as Record<string, unknown>).admin).toBeUndefined()
  })

  it.each([['square'], ['p45'], ['p34'], ['story'], ['l43']])('UT-SA-07: kind %s allowed', async (kind) => {
    await trackShare(UUID, 'link', { kind })
    expect(m.adminRpc.mock.calls[0][1].p_meta).toEqual({ kind })
  })

  it('IT-SA-08: guest → p_user null and actor is the hashed key', async () => {
    m.uid.mockResolvedValue(null)
    m.actor.mockResolvedValue('a:abc')
    await trackShare(UUID, 'link')
    expect(m.adminRpc.mock.calls[0][1]).toMatchObject({ p_user: null, p_actor: 'a:abc' })
  })

  it('IT-SA-09: counted mirrors DB boolean (true only when data === true)', async () => {
    m.adminRpc.mockResolvedValue({ data: true, error: null })
    expect(await trackShare(UUID, 'link')).toEqual({ ok: true, counted: true })
    m.adminRpc.mockResolvedValue({ data: false, error: null })
    expect(await trackShare(UUID, 'link')).toEqual({ ok: true, counted: false })
    m.adminRpc.mockResolvedValue({ data: 'true', error: null })
    expect((await trackShare(UUID, 'link')).counted).toBe(false)
  })

  it('IT-SA-10: DB error → ok:false and logs message only', async () => {
    m.adminRpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    expect(await trackShare(UUID, 'link')).toEqual({ ok: false })
    expect(console.error).toHaveBeenCalledWith('[trackShare]', 'boom')
  })
})

describe('createShareLink', () => {
  it.each([[123, 'q'], ['s', 123], [null, 'q']])('UT-SL2-01: bad arg types (%j,%j) → null', async (s, q) => {
    expect(await createShareLink(s as never, q as never)).toEqual({ code: null })
    expect(m.rate).not.toHaveBeenCalled()
  })

  it('SEC-SL2-02: query over 900 chars rejected before rate-limit or DB', async () => {
    expect(await createShareLink('s', 'x'.repeat(901))).toEqual({ code: null })
    expect(m.getArticle).not.toHaveBeenCalled()
  })

  it('UT-SL2-03: exactly 900 chars accepted', async () => {
    m.adminRpc.mockResolvedValue({ data: 'abcd0123', error: null })
    expect((await createShareLink('s', 'x'.repeat(900))).code).toBe('abcd0123')
  })

  it('SEC-SL2-04: rate-limited → code null + limited flag, no article lookup', async () => {
    m.rate.mockResolvedValue(10)
    expect(await createShareLink('s', 'q')).toEqual({ code: null, limited: true })
    expect(m.rate).toHaveBeenCalledWith('link')
    expect(m.getArticle).not.toHaveBeenCalled()
  })

  it('IT-SL2-05: unknown article → null, no RPC', async () => {
    m.getArticle.mockResolvedValue(null)
    expect(await createShareLink('missing', 'q')).toEqual({ code: null })
    expect(m.adminRpc).not.toHaveBeenCalled()
  })

  it('UT-SL2-06: inverted range (e < s) → null', async () => {
    m.parseOptions.mockReturnValue({ s: 5, e: 2 })
    expect(await createShareLink('s', 'q')).toEqual({ code: null })
    expect(m.adminRpc).not.toHaveBeenCalled()
  })

  it('IT-SL2-07: creates link with sanitized query (ogQuery), article id, actor', async () => {
    m.adminRpc.mockResolvedValue({ data: 'abcd0123', error: null })
    expect(await createShareLink('s', 'raw&evil=1')).toEqual({ code: 'abcd0123' })
    expect(m.adminRpc).toHaveBeenCalledWith('create_share_link_svc', {
      p_user: 'user-1', p_article_id: UUID, p_query: 's=0&e=1', p_actor: 'u:user-1', p_sig: null,
    })
    expect(m.parseOptions).toHaveBeenCalledWith(new URLSearchParams('raw&evil=1'))
  })

  it('SEC-SL2-08: no Plus in card → no signature even for entitled user', async () => {
    m.ent.mockResolvedValue({ ...NO_ENT, customBg: true })
    m.anyPlus.mockReturnValue(false)
    await createShareLink('s', 'q')
    expect(m.sign).not.toHaveBeenCalled()
    expect(m.adminRpc.mock.calls[0][1].p_sig).toBeNull()
  })

  it('SEC-SL2-09: Plus used + fully entitled → signed', async () => {
    m.plusUsed.mockReturnValue({ customBg: true, layouts: true, multi: false })
    m.anyPlus.mockReturnValue(true)
    m.ent.mockResolvedValue({ ...NO_ENT, customBg: true, layouts: true })
    m.sign.mockReturnValue('sig123')
    await createShareLink('s', 'q')
    expect(m.sign).toHaveBeenCalledWith('s', { s: 0, e: 1 })
    expect(m.adminRpc.mock.calls[0][1].p_sig).toBe('sig123')
  })

  it.each([
    ['custom bg only', { customBg: true, layouts: false, multi: false }, { customBg: false }],
    ['layouts only', { customBg: false, layouts: true, multi: false }, { layouts: false }],
    ['multi only', { customBg: false, layouts: false, multi: true }, { multi: false }],
    ['2 of 3 entitled', { customBg: true, layouts: true, multi: false }, { customBg: true, layouts: false }],
  ])('SEC-SL2-10: %s used without entitlement → NOT signed (free user cannot mint Plus previews)', async (_n, use, ent) => {
    m.plusUsed.mockReturnValue(use)
    m.anyPlus.mockReturnValue(true)
    m.ent.mockResolvedValue({ ...NO_ENT, ...ent })
    await createShareLink('s', 'q')
    expect(m.sign).not.toHaveBeenCalled()
    expect(m.adminRpc.mock.calls[0][1].p_sig).toBeNull()
  })

  it('IT-SL2-11: link is still created (unsigned) when entitlement is missing', async () => {
    m.plusUsed.mockReturnValue({ customBg: true, layouts: false, multi: false })
    m.anyPlus.mockReturnValue(true)
    m.adminRpc.mockResolvedValue({ data: 'abcd0123', error: null })
    expect((await createShareLink('s', 'q')).code).toBe('abcd0123')
  })

  it('IT-SL2-12: DB error → null; non-string data → null', async () => {
    m.adminRpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect(await createShareLink('s', 'q')).toEqual({ code: null })
    m.adminRpc.mockResolvedValue({ data: 42, error: null })
    expect(await createShareLink('s', 'q')).toEqual({ code: null })
  })
})

describe('getShareStats', () => {
  it('SEC-SS-01: invalid id → null without DB call', async () => {
    expect(await getShareStats('nope')).toBeNull()
    expect(m.sbRpc).not.toHaveBeenCalled()
  })
  it('IT-SS-02: uses the user-scoped client (DB enforces ownership), not service role', async () => {
    m.sbRpc.mockResolvedValue({ data: { totals: {}, days: [] }, error: null })
    expect(await getShareStats(UUID)).toEqual({ totals: {}, days: [] })
    expect(m.sbRpc).toHaveBeenCalledWith('share_stats', { p_article_id: UUID })
    expect(m.adminRpc).not.toHaveBeenCalled()
  })
  it('IT-SS-03: non-owner (DB returns null) → null', async () => {
    expect(await getShareStats(UUID)).toBeNull()
  })
  it('IT-SS-04: error → null', async () => {
    m.sbRpc.mockResolvedValue({ data: { totals: {} }, error: { message: 'x' } })
    expect(await getShareStats(UUID)).toBeNull()
  })
})

describe('listSharePresets', () => {
  const chain = (res: unknown) => {
    const limit = vi.fn().mockResolvedValue(res)
    const order = vi.fn(() => ({ limit }))
    m.sbFrom.mockReturnValue({ select: vi.fn(() => ({ order })) })
    return { order, limit }
  }

  it('IT-SP-01: not entitled → [] and DB untouched', async () => {
    expect(await listSharePresets()).toEqual([])
    expect(m.sbFrom).not.toHaveBeenCalled()
  })
  it('IT-SP-02: entitled → rows ordered by created_at asc, capped at 12', async () => {
    m.ent.mockResolvedValue({ ...NO_ENT, presets: true })
    const { order, limit } = chain({ data: [{ id: '1', name: 'a', q: 'x' }], error: null })
    expect(await listSharePresets()).toEqual([{ id: '1', name: 'a', q: 'x' }])
    expect(order).toHaveBeenCalledWith('created_at', { ascending: true })
    expect(limit).toHaveBeenCalledWith(12)
  })
  it('IT-SP-03: error / null data → []', async () => {
    m.ent.mockResolvedValue({ ...NO_ENT, presets: true })
    chain({ data: null, error: { message: 'x' } })
    expect(await listSharePresets()).toEqual([])
    chain({ data: null, error: null })
    expect(await listSharePresets()).toEqual([])
  })
})

describe('saveSharePreset', () => {
  beforeEach(() => m.ent.mockResolvedValue({ ...NO_ENT, presets: true }))

  it.each([[''], ['   '], [123 as never], [null as never]])('UT-SV-01: invalid name %j → invalid', async (n) => {
    expect(await saveSharePreset(n, 'q')).toEqual({ ok: false, error: 'invalid' })
  })
  it('UT-SV-02: query over 900 chars or non-string → invalid', async () => {
    expect(await saveSharePreset('a', 'x'.repeat(901))).toEqual({ ok: false, error: 'invalid' })
    expect(await saveSharePreset('a', 5 as never)).toEqual({ ok: false, error: 'invalid' })
  })
  it('SEC-SV-03: guest → auth (checked before plan)', async () => {
    m.uid.mockResolvedValue(null)
    m.ent.mockResolvedValue(NO_ENT)
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'auth' })
  })
  it('SEC-SV-04: logged-in free user → plus, and DB is not called', async () => {
    m.ent.mockResolvedValue(NO_ENT)
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'plus' })
    expect(m.sbRpc).not.toHaveBeenCalled()
  })
  it('SEC-SV-05: rate-limited → failed', async () => {
    m.rate.mockResolvedValue(5)
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'failed' })
    expect(m.rate).toHaveBeenCalledWith('preset')
    expect(m.sbRpc).not.toHaveBeenCalled()
  })
  it('UT-SV-06: name is trimmed, whitespace-collapsed and cut to 24', async () => {
    m.sbRpc.mockResolvedValue({ data: 'id-1', error: null })
    const r = await saveSharePreset('  My   cool\n style  ' + 'x'.repeat(40), 'q')
    expect(r.ok && r.preset.name).toBe(('My cool style ' + 'x'.repeat(40)).slice(0, 24))
    expect(m.sbRpc.mock.calls[0][1].p_name).toHaveLength(24)
  })
  it('SEC-SV-07: query is sanitized through styleFromQuery/styleQuery before storing', async () => {
    m.sbRpc.mockResolvedValue({ data: 'id-1', error: null })
    const r = await saveSharePreset('a', 'raw&s=0&e=9&evil=1')
    expect(m.styleFromQuery).toHaveBeenCalledWith('raw&s=0&e=9&evil=1')
    expect(m.sbRpc).toHaveBeenCalledWith('save_share_preset', { p_name: 'a', p_q: 'clean-q' })
    expect(r).toEqual({ ok: true, preset: { id: 'id-1', name: 'a', q: 'clean-q' } })
  })
  it('IT-SV-08: DB errors map to limit / plus / failed', async () => {
    m.sbRpc.mockResolvedValue({ data: null, error: { message: 'preset_limit reached' } })
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'limit' })
    m.sbRpc.mockResolvedValue({ data: null, error: { message: 'feature_required:share.presets' } })
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'plus' })
    m.sbRpc.mockResolvedValue({ data: null, error: { message: 'weird' } })
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'failed' })
  })
  it('IT-SV-09: non-string id from DB → failed', async () => {
    m.sbRpc.mockResolvedValue({ data: null, error: null })
    expect(await saveSharePreset('a', 'q')).toEqual({ ok: false, error: 'failed' })
  })
  it('IT-SV-10: DB-level gate wins when UI/cache entitlement is stale (plan cancelled mid-session)', async () => {
    m.sbRpc.mockResolvedValue({ data: null, error: { message: 'feature_required:share.presets' } })
    expect((await saveSharePreset('a', 'q'))).toEqual({ ok: false, error: 'plus' })
  })

  // F-NEW-22 (P3): slice(0,24) นับเป็น UTF-16 → อีโมจิที่คาบขอบ 24 ถูกตัดครึ่ง เหลือ lone surrogate เก็บลง DB และ render เป็น � (ควรตัดตาม code point)
  it.fails('UT-SV-11: truncation never leaves a lone surrogate', async () => {
    m.sbRpc.mockResolvedValue({ data: 'id', error: null })
    const r = await saveSharePreset('a'.repeat(23) + '😀', 'q')
    expect(r.ok && r.preset.name).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/)
  })
})

describe('deleteSharePreset', () => {
  it.each([['x'], [''], [5 as never], ['1; drop']])('SEC-DP-01: invalid id %j → false, no DB', async (id) => {
    expect(await deleteSharePreset(id)).toBe(false)
    expect(m.sbRpc).not.toHaveBeenCalled()
  })
  it('IT-DP-02: calls delete_share_preset with user-scoped client', async () => {
    expect(await deleteSharePreset(UUID)).toBe(true)
    expect(m.sbRpc).toHaveBeenCalledWith('delete_share_preset', { p_id: UUID })
    expect(m.adminRpc).not.toHaveBeenCalled()
  })
  it('IT-DP-03: error → false', async () => {
    m.sbRpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect(await deleteSharePreset(UUID)).toBe(false)
  })
})
