// apps/web/src/features/profile/lib/stats.test.ts  ·  UT-PSTAT-01..13 (P2)
// เวลาในโค้ดนับตามเวลาไทย (UTC+7 คงที่) → ต้องได้ผลเหมือนกันทั้ง TZ=UTC และ TZ=Asia/Bangkok
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { computeProfileStats, ACTIVITY_WEEKS } from './stats'
import { COLOR_TOKENS } from '@/lib/palette'
import { isMixed } from '@/features/articles/lib/detect-lang'

type Input = Parameters<typeof computeProfileStats>[0][number]

const NOW = '2026-11-26T05:00:00Z' // พฤหัส 26 พ.ย. 2026 12:00 เวลาไทย
const setNow = (iso: string) => vi.setSystemTime(new Date(iso))

const art = (o: Partial<Input> = {}): Input =>
  ({ moods: [], category: 'essay', reading_minutes: 0, clip_id: null, lang: 'th', lang_mix: {}, published_at: '2026-11-20T05:00:00Z', save_count: 0, ...o }) as unknown as Input

const tax = (slug: string, color_token: string) => ({ slug, color_token, name_th: `th-${slug}`, name_en: `en-${slug}` }) as never
const MOODS = [tax('calm', 'teal'), tax('joy', 'accent'), tax('sad', 'indigo'), tax('m4', 'wine'), tax('m5', 'olive'), tax('m6', 'plum')]
const CATS = [tax('essay', 'wine'), tax('poem', 'plum')]

const stats = (list: Input[]) => computeProfileStats(list, CATS, MOODS)
const cell = (s: ReturnType<typeof stats>, date: string) => s.activity.find((c) => c.date === date)

beforeEach(() => { vi.useFakeTimers(); setNow(NOW) })
afterEach(() => { vi.useRealTimers() })

describe('activity grid', () => {
  it('รายการว่าง: ทุกช่อง 0, ไม่มี firstPublishedAt/topCategory/mood', () => {
    const s = stats([])
    expect(s.moodShares).toEqual([])
    expect(s.topCategory).toBeUndefined()
    expect(s.firstPublishedAt).toBeUndefined()
    expect(s.activityTotal).toBe(0)
    expect(s.activeWeeks).toBe(0)
    expect(s.activity.every((c) => c.n === 0)).toBe(true)
  })

  it('วันพฤหัส 26 พ.ย. 2026 → 180 ช่อง เริ่มอาทิตย์ 2026-05-31 จบ 2026-11-26', () => {
    const s = stats([])
    expect(s.activity).toHaveLength(180)
    expect(s.activity[0].date).toBe('2026-05-31')
    expect(new Date(`${s.activity[0].date}T00:00:00Z`).getUTCDay()).toBe(0)
    expect(s.activity.at(-1)!.date).toBe('2026-11-26')
    expect(Math.ceil(s.activity.length / 7)).toBe(ACTIVITY_WEEKS)
  })

  it('วันอาทิตย์ → 176 ช่อง (สัปดาห์สุดท้ายมี 1 ช่อง); วันเสาร์ → 182 ช่อง', () => {
    setNow('2026-11-22T05:00:00Z')
    expect(stats([]).activity).toHaveLength(176)
    setNow('2026-11-28T05:00:00Z')
    expect(stats([]).activity).toHaveLength(182)
  })

  it('"วันนี้" นับตามเวลาไทย: 16:59:59Z ยังเป็นวันที่ 25, 17:00:00Z เป็นวันที่ 26', () => {
    setNow('2026-11-25T16:59:59Z')
    expect(stats([]).activity.at(-1)!.date).toBe('2026-11-25')
    setNow('2026-11-25T17:00:00Z')
    expect(stats([]).activity.at(-1)!.date).toBe('2026-11-26')
  })

  it('ขอบวันไทยของบทความ: 16:59:59.999Z → วันที่ 25, 17:00:00Z → วันที่ 26', () => {
    const s = stats([art({ published_at: '2026-11-25T16:59:59.999Z' }), art({ published_at: '2026-11-25T17:00:00.000Z' })])
    expect(cell(s, '2026-11-25')!.n).toBe(1)
    expect(cell(s, '2026-11-26')!.n).toBe(1)
    expect(s.activityTotal).toBe(2)
  })

  it('ขอบหน้าต่าง: ช่องแรกนับ, วินาทีก่อนหน้าไม่นับ', () => {
    const s = stats([art({ published_at: '2026-05-30T17:00:00Z' }), art({ published_at: '2026-05-30T16:59:59Z' })])
    expect(cell(s, '2026-05-31')!.n).toBe(1)
    expect(s.activityTotal).toBe(1)
  })

  it('อนาคต: วันนี้ (ไทย) นับ, พรุ่งนี้ (ไทย) ไม่นับ', () => {
    const s = stats([art({ published_at: '2026-11-26T05:00:01Z' }), art({ published_at: '2026-11-26T17:00:00Z' })])
    expect(cell(s, '2026-11-26')!.n).toBe(1)
    expect(s.activityTotal).toBe(1)
  })

  it('published_at ผิดรูป/ว่าง/null → ไม่นับ ไม่ throw', () => {
    const s = stats([art({ published_at: 'abc' }), art({ published_at: '' }), art({ published_at: null as never })])
    expect(s.activityTotal).toBe(0)
    expect(s.firstPublishedAt).toBeUndefined()
  })

  it('activeWeeks นับสัปดาห์ (คอลัมน์) ที่มีเผยแพร่ ไม่ใช่จำนวนวัน', () => {
    const s = stats([
      art({ published_at: '2026-11-26T05:00:00Z' }), // พฤ. สัปดาห์ที่ 25
      art({ published_at: '2026-11-24T05:00:00Z' }), // อ.  สัปดาห์ที่ 25
      art({ published_at: '2026-11-01T05:00:00Z' }), // อา. สัปดาห์ที่ 22
    ])
    expect(s.activityTotal).toBe(3)
    expect(s.activeWeeks).toBe(2)
  })
})

describe('mood / category', () => {
  it('ตัด mood ที่ไม่รู้จักก่อนคำนวณ pct', () => {
    const s = stats([art({ moods: ['calm', 'joy'] }), art({ moods: ['calm'] }), art({ moods: ['calm', 'ghost'] })])
    expect(s.moodShares.map((m) => [m.slug, m.count, m.pct])).toEqual([['calm', 3, 75], ['joy', 1, 25]])
    expect(s.moodShares[0]).toMatchObject({ token: 'teal', name_th: 'th-calm', name_en: 'en-calm' })
  })
  it('จำนวนเท่ากัน → เรียงตามลำดับที่พบก่อน (เสถียร)', () => {
    const s = stats([art({ moods: ['joy', 'calm'] }), art({ moods: ['calm', 'joy'] })])
    expect(s.moodShares.map((m) => m.slug)).toEqual(['joy', 'calm'])
  })
  it('จำกัด 5 อันดับ; lock: pct ผลรวมอาจไม่ถึง 100 (6 mood เท่ากัน → 17×5 = 85)', () => {
    const s = stats([art({ moods: ['calm', 'joy', 'sad', 'm4', 'm5', 'm6'] })])
    expect(s.moodShares).toHaveLength(5)
    expect(s.moodShares.every((m) => m.pct === 17)).toBe(true)
    expect(s.moodShares.reduce((a, m) => a + m.pct, 0)).toBe(85)
  })
  it('topCategory = หมวดที่พบมากสุด; slug ที่ไม่มีใน taxonomy → undefined', () => {
    expect(stats([art({ category: 'poem' }), art({ category: 'essay' }), art({ category: 'poem' })]).topCategory?.slug).toBe('poem')
    expect(stats([art({ category: 'zzz' })]).topCategory).toBeUndefined()
  })
})

describe('palette', () => {
  it('3 สี ไม่ซ้ำ อยู่ใน COLOR_TOKENS (รวมกรณีรายการว่าง)', () => {
    for (const list of [[], [art({ moods: ['calm'] })], [art({ moods: ['calm', 'joy', 'sad'], category: 'poem' })]]) {
      const p = stats(list).palette
      expect(p).toHaveLength(3)
      expect(new Set(p).size).toBe(3)
      for (const t of p) expect(COLOR_TOKENS).toContain(t)
    }
  })
  it('สีแรก = สีของ mood ที่พบบ่อยที่สุด', () => {
    expect(stats([art({ moods: ['sad'] }), art({ moods: ['sad', 'joy'] })]).palette[0]).toBe('indigo')
  })
})

describe('ผลรวมและฟิลด์อื่น', () => {
  it('totalMinutes/totalSaves: null/undefined นับเป็น 0 (ไม่เป็น NaN)', () => {
    const s = stats([art({ reading_minutes: 5, save_count: 2 }), art({ reading_minutes: null as never, save_count: undefined as never })])
    expect(s.totalMinutes).toBe(5)
    expect(s.totalSaves).toBe(2)
  })
  it('soundtrackCount นับเฉพาะ clip_id ที่มีค่า', () => {
    expect(stats([art({ clip_id: 'c1' }), art({ clip_id: '' as never }), art({ clip_id: null })]).soundtrackCount).toBe(1)
  })
  it('langs: ไม่ mix → lang ตัวพิมพ์ใหญ่ ไม่ซ้ำ', () => {
    expect(stats([art({ lang: 'th' }), art({ lang: 'en' }), art({ lang: 'th' })]).langs).toEqual(['TH', 'EN'])
  })
  it('langs: บทความ mixed → ใช้คีย์ของ lang_mix แทน lang', () => {
    const mix = { th: 0.5, ja: 0.5 } as never
    expect(isMixed(mix)).toBe(true) // precondition: ให้ล้มตรงนี้ถ้า isMixed เปลี่ยนความหมาย
    expect(stats([art({ lang: 'th', lang_mix: mix })]).langs).toEqual(['TH', 'JA'])
  })
  it('firstPublishedAt = วันเผยแพร่เก่าสุด (ISO) แม้อยู่นอกหน้าต่าง activity; ข้ามค่า NaN', () => {
    const s = stats([art({ published_at: '2026-04-01T00:00:00Z' }), art({ published_at: '2026-03-01T00:00:00Z' }), art({ published_at: 'bad' })])
    expect(s.firstPublishedAt).toBe('2026-03-01T00:00:00.000Z')
  })
  it('ไม่ mutate อินพุต (freeze ทั้งลิสต์)', () => {
    const list = Object.freeze([Object.freeze(art({ moods: Object.freeze(['calm']) as never }))]) as unknown as Input[]
    expect(() => stats(list)).not.toThrow()
  })
})

describe('ข้อควรระวัง (lock พฤติกรรม)', () => {
  // F-NEW-16: stats ไม่กรอง draft/ไม่ published → ผู้เรียก (page/share-card) ต้องส่งเฉพาะบทความ published+public
  it('lock: บทความ published_at = null ยังถูกนับใน mood/นาที (ไม่นับใน activity)', () => {
    const s = stats([art({ published_at: null as never, moods: ['calm'], reading_minutes: 10 })])
    expect(s.moodShares[0].slug).toBe('calm')
    expect(s.totalMinutes).toBe(10)
    expect(s.activityTotal).toBe(0)
  })
})
