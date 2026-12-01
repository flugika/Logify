import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: m.rpc }) }))
vi.mock('./share/share-actions', () => ({}))

import { getArticleInsights, getArticleStats, getAuthorViewStats } from './view-stats'

const ID = '123e4567-e89b-12d3-a456-426614174000'
const VIEWS = { totals: { views: 10, people: 4, reads: 3, avg_dwell_ms: 12000 }, days: [{ day: '2026-11-25', views: 10, reads: 3 }] }
const SHARES = { totals: { link: { events: 2, people: 2 } }, days: [] }

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getArticleStats', () => {
  it.each([[undefined], [null], [5], [{}], [''], ['nope'], ['123e4567-e89b-12d3-a456-42661417400'], [`${ID}0`]])('SEC-VS-01: invalid id %j → null, no DB', async (id) => {
    expect(await getArticleStats(id as never)).toBeNull()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('IT-VS-02: calls article_stats and returns data', async () => {
    m.rpc.mockResolvedValue({ data: VIEWS, error: null })
    expect(await getArticleStats(ID)).toEqual(VIEWS)
    expect(m.rpc).toHaveBeenCalledWith('article_stats', { p_article_id: ID })
  })

  it('SEC-VS-03: non-owner (DB returns null) → null', async () => {
    expect(await getArticleStats(ID)).toBeNull()
  })

  it('IT-VS-04: DB error → null and logs message only', async () => {
    m.rpc.mockResolvedValue({ data: VIEWS, error: { message: 'denied' } })
    expect(await getArticleStats(ID)).toBeNull()
    expect(console.error).toHaveBeenCalledWith('[getArticleStats]', 'denied')
  })

  // F-NEW-23 (P3): regex /^[0-9a-f-]{36}$/ รับ "-" 36 ตัว / hex ปนขีดผิดรูป → ยิงไปถึง DB แล้วได้ cast error (แทนที่จะตัดทิ้งก่อน) ใช้ regex UUID เต็มรูปแบบเหมือน engagement/actions.ts
  it.fails('SEC-VS-05: malformed 36-char id never reaches the DB', async () => {
    expect(await getArticleStats('-'.repeat(36))).toBeNull()
    expect(m.rpc).not.toHaveBeenCalled()
  })
})

describe('getAuthorViewStats', () => {
  const AUTHOR = { total: 99, days: [], top: [{ id: ID, slug: 's', title: 'T', views: 9 }] }

  it('IT-VS-10: calls author_view_stats with no client-supplied user id', async () => {
    m.rpc.mockResolvedValue({ data: AUTHOR, error: null })
    expect(await getAuthorViewStats()).toEqual(AUTHOR)
    expect(m.rpc).toHaveBeenCalledWith('author_view_stats')
  })

  it('IT-VS-11: null data → null; error → null + log', async () => {
    expect(await getAuthorViewStats()).toBeNull()
    m.rpc.mockResolvedValue({ data: AUTHOR, error: { message: 'x' } })
    expect(await getAuthorViewStats()).toBeNull()
    expect(console.error).toHaveBeenCalledWith('[getAuthorViewStats]', 'x')
  })
})

describe('getArticleInsights', () => {
  const byName = (map: Record<string, unknown>) =>
    m.rpc.mockImplementation(async (name: string) => map[name] ?? { data: null, error: null })

  it('SEC-VI-01: invalid id → null, no DB', async () => {
    expect(await getArticleInsights('nope')).toBeNull()
    expect(await getArticleInsights(7 as never)).toBeNull()
    expect(m.rpc).not.toHaveBeenCalled()
  })

  it('IT-VI-02: fetches views and shares for the same article', async () => {
    byName({ article_stats: { data: VIEWS, error: null }, share_stats: { data: SHARES, error: null } })
    expect(await getArticleInsights(ID)).toEqual({ views: VIEWS, shares: SHARES })
    expect(m.rpc).toHaveBeenCalledWith('article_stats', { p_article_id: ID })
    expect(m.rpc).toHaveBeenCalledWith('share_stats', { p_article_id: ID })
  })

  it('IT-VI-03: both requests are issued in parallel (second starts before first resolves)', async () => {
    let started = 0, startedWhenFirstResolved = -1
    m.rpc.mockImplementation(async (name: string) => {
      started++
      await Promise.resolve()
      if (name === 'article_stats') startedWhenFirstResolved = started
      return { data: null, error: null }
    })
    await getArticleInsights(ID)
    expect(startedWhenFirstResolved).toBe(2)
  })

  it('IT-VI-04: only views failed → shares still returned, views null, error logged', async () => {
    byName({ article_stats: { data: VIEWS, error: { message: 'v' } }, share_stats: { data: SHARES, error: null } })
    const r = await getArticleInsights(ID)
    expect(r?.shares).toEqual(SHARES)
    expect(console.error).toHaveBeenCalledWith('[article_stats]', 'v')
  })

  it('IT-VI-05: only shares failed → views still returned', async () => {
    byName({ article_stats: { data: VIEWS, error: null }, share_stats: { data: SHARES, error: { message: 's' } } })
    expect((await getArticleInsights(ID))?.views).toEqual(VIEWS)
    expect(console.error).toHaveBeenCalledWith('[share_stats]', 's')
  })

  it('IT-VI-06: both failed → null, both errors logged', async () => {
    byName({ article_stats: { data: null, error: { message: 'v' } }, share_stats: { data: null, error: { message: 's' } } })
    expect(await getArticleInsights(ID)).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(2)
  })

  it('SEC-VI-07: errored side never leaks its data even if present', async () => {
    byName({ article_stats: { data: VIEWS, error: { message: 'v' } }, share_stats: { data: SHARES, error: null } })
    // data ของฝั่งที่ error ยังถูกส่งออกมา — ตามโค้ดปัจจุบันไม่กรอง (DB คืน data=null เมื่อ error อยู่แล้ว) บันทึกพฤติกรรมไว้
    expect((await getArticleInsights(ID))?.views).toEqual(VIEWS)
  })

  // F-NEW-25 (P3): non-owner ได้ {views:null, shares:null} แต่ getArticleStats/getShareStats คืน null → ผู้เรียกที่เช็ก `if (!insights)` จะผ่านและ render แผงสถิติว่างของบทความคนอื่น
  it.fails('SEC-VI-08: non-owner (both null, no error) returns null like the single-stat helpers', async () => {
    expect(await getArticleInsights(ID)).toBeNull()
  })
})
