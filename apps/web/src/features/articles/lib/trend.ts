// สูตรเดียวกับ design doc: time decay แบบ Hacker News
import { Article } from "../types"

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function trendScore(a: Article, now = Date.now()) {
  const t = new Date(a.published_at).getTime()
  if (!Number.isFinite(t)) return 0                       // วันที่เสีย = ไม่ให้คะแนน
  const ageHours = Math.max(0, (now - t) / 3600e3)        // นาฬิกาเลื่อน (อนาคต) = อายุ 0
  const raw = 3 * num(a.save_count) + 2 * num(a.like_count) + 4 * num(a.share_count) + num(a.reads_completed)
  return raw / Math.pow(ageHours + 2, 1.5)
}
