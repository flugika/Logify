import type { Taxonomy } from '@/lib/data'
import { isMixed } from '@/features/articles/lib/detect-lang'
import { PALETTE, COLOR_TOKENS, tokenVar, type ColorToken } from '@/lib/palette'
import { Article } from '@/features/articles/types'

export { tokenVar }

type Input = Pick<Article, 'moods' | 'category' | 'reading_minutes' | 'clip_id' | 'lang' | 'lang_mix' | 'published_at' | 'save_count'>

export type MoodShare = { slug: string; token: Taxonomy['color_token']; name_th: string; name_en: string; count: number; pct: number }
export type ActivityCell = { date: string; n: number }

export type ProfileStats = {
  moodShares: MoodShare[]
  topCategory?: Taxonomy
  /** 3 token สี (ชื่อ เช่น 'indigo') ใช้ทำ aurora / avatar / ambient */
  palette: [string, string, string]
  totalMinutes: number
  totalSaves: number
  soundtrackCount: number
  langs: string[]
  /** วันที่เผยแพร่เรื่องแรก (ISO) */
  firstPublishedAt?: string
  /** ช่องรายวัน ACTIVITY_WEEKS สัปดาห์ล่าสุด เรียงจากอาทิตย์ของสัปดาห์แรก → วันนี้ (ใช้กับ grid-flow-col 7 แถว) */
  activity: ActivityCell[]
  activityTotal: number
  /** จำนวนสัปดาห์ (จาก ACTIVITY_WEEKS) ที่มีการเผยแพร่อย่างน้อย 1 เรื่อง */
  activeWeeks: number
}

// สีสำรองเรียงตามพาเลตต์ และ hue ของแต่ละสีมาจาก lib/palette.ts ที่เดียว (ไม่ต้องแก้ตารางที่นี่เมื่อเปลี่ยนสี)
const FALLBACK: string[] = COLOR_TOKENS
const MIN_GAP = 35
const hueGap = (a: string, b: string) => {
  const d = Math.abs((PALETTE[a as ColorToken]?.hue ?? 0) - (PALETTE[b as ColorToken]?.hue ?? 0))
  return Math.min(d, 360 - d)
}

const rank = (keys: string[]) => {
  const m = new Map<string, number>()
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1])
}

export const ACTIVITY_WEEKS = 26
const DAY = 86_400_000
// วัน/สัปดาห์นับตามเวลาไทย (UTC+7 ไม่มี DST) ไม่ว่า server จะอยู่ timezone ไหน
const TZ_OFFSET = 7 * 3_600_000
const dayIndex = (ms: number) => Math.floor((ms + TZ_OFFSET) / DAY) // จำนวนวันนับจาก 1970-01-01 (เวลาไทย)

/** นับจำนวนเรื่องที่เผยแพร่รายวัน ย้อนหลัง ACTIVITY_WEEKS สัปดาห์ เริ่มที่วันอาทิตย์ เพื่อให้คอลัมน์ = 1 สัปดาห์ */
function buildActivity(list: Input[]) {
  const today = dayIndex(Date.now())
  const dow = (today + 4) % 7 // 1970-01-01 เป็นวันพฤหัส → 0 = อาทิตย์
  const start = today - (dow + (ACTIVITY_WEEKS - 1) * 7)
  const days = today - start + 1
  const counts = new Array<number>(days).fill(0)
  for (const a of list) {
    const t = Date.parse(a.published_at)
    if (Number.isNaN(t)) continue
    const i = dayIndex(t) - start
    if (i >= 0 && i < days) counts[i]++
  }
  const activity: ActivityCell[] = counts.map((n, i) => ({ n, date: new Date((start + i) * DAY).toISOString().slice(0, 10) }))
  const weeks = new Set<number>()
  counts.forEach((n, i) => { if (n > 0) weeks.add(Math.floor(i / 7)) })
  return { activity, activityTotal: counts.reduce((s, n) => s + n, 0), activeWeeks: weeks.size }
}

/** คำนวณทุกอย่างจากรายการเรื่องที่มีอยู่ ไม่ต้องเพิ่มคอลัมน์ใน DB */
export function computeProfileStats(list: Input[], categories: Taxonomy[], moods: Taxonomy[]): ProfileStats {
  const moodRank = rank(list.flatMap((a) => a.moods))
  const known = moodRank
    .map(([slug, count]) => ({ m: moods.find((x) => x.slug === slug), count }))
    .filter((x): x is { m: Taxonomy; count: number } => !!x.m)
  const total = known.reduce((s, x) => s + x.count, 0)
  const moodShares: MoodShare[] = known.slice(0, 5).map(({ m, count }) => ({
    slug: m.slug, token: m.color_token, name_th: m.name_th, name_en: m.name_en,
    count, pct: Math.round((count / total) * 100),
  }))

  const topSlug = rank(list.map((a) => a.category))[0]?.[0]
  const topCategory = categories.find((c) => c.slug === topSlug)

  const tokens = [...moodShares.slice(0, 3).map((m) => m.token as string), topCategory?.color_token as string | undefined]
    .filter((x): x is string => !!x)

  // เลือกสีตามลำดับความถี่ แต่ข้ามสีที่เฉดใกล้กับสีที่เลือกแล้ว (ห่าง < MIN_GAP องศา)
  const palette: string[] = []
  for (const t of [...new Set(tokens), ...FALLBACK]) {
    if (palette.length >= 3) break
    if (palette.every((p) => hueGap(p, t) >= MIN_GAP)) palette.push(t)
  }
  // กันกรณีไม่ครบ 3 ให้เติมจาก FALLBACK ตรงๆ
  for (const f of FALLBACK) if (palette.length < 3 && !palette.includes(f)) palette.push(f)

  const langs = [...new Set(list.flatMap((a) => (isMixed(a.lang_mix) ? Object.keys(a.lang_mix) : [a.lang]).map((l) => l.toUpperCase())))]

  const firstMs = list.reduce((m, a) => {
    const t = Date.parse(a.published_at)
    return Number.isNaN(t) ? m : Math.min(m, t)
  }, Infinity)

  return {
    moodShares,
    topCategory,
    palette: palette.slice(0, 3) as [string, string, string],
    totalMinutes: list.reduce((s, a) => s + (a.reading_minutes || 0), 0),
    totalSaves: list.reduce((s, a) => s + (a.save_count || 0), 0),
    soundtrackCount: list.filter((a) => a.clip_id).length,
    langs,
    firstPublishedAt: Number.isFinite(firstMs) ? new Date(firstMs).toISOString() : undefined,
    ...buildActivity(list),
  }
}