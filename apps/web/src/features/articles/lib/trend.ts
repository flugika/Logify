// สูตรเดียวกับ design doc: time decay แบบ Hacker News
import { Article } from "../types"

// ของจริงคำนวณใน Postgres ด้วย pg_cron → ตาราง article_trend
export function trendScore(a: Article, now = Date.now()) {
  const ageHours = (now - new Date(a.published_at).getTime()) / 3600e3
  const raw = 3 * a.save_count + 2 * a.like_count + 4 * a.share_count + 1 * a.reads_completed
  return raw / Math.pow(ageHours + 2, 1.5)
}
