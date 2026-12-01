import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import type { AffinityRow, ReadingProfile } from '../types'

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)

function parseRows(v: unknown): AffinityRow[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .map((r) => ({
      slug: str(r.slug),
      token: str(r.token, 'accent'),
      name_th: str(r.name_th),
      name_en: str(r.name_en),
      long: num(r.long),
      recent: num(r.recent),
    }))
    .filter((r) => r.slug)
}

/** โปรไฟล์การอ่านของผู้ใช้ที่ล็อกอิน (cache ต่อ request: หน้า + คอมโพเนนต์ลูกเรียกซ้ำได้) — ไม่ล็อกอิน/พลาด = null */
export const getMyReadingProfile = cache(async (): Promise<ReadingProfile | null> => {
  const uid = await getCurrentUserId()
  if (!uid) return null
  try {
    const sb = await createClient()
    const { data, error } = await sb.rpc('my_reading_profile')
    if (error || !data || typeof data !== 'object') {
      if (error) console.error('[my_reading_profile]', error.message)
      return null
    }
    const d = data as Record<string, unknown>
    return {
      personalize: d.personalize !== false,
      resetAt: typeof d.reset_at === 'string' ? d.reset_at : null,
      massLong: num(d.mass_long),
      massRecent: num(d.mass_recent),
      articles30d: num(d.articles_30d),
      completed30d: num(d.completed_30d),
      confident: d.confident === true,
      updatedAt: typeof d.updated_at === 'string' ? d.updated_at : null,
      moods: parseRows(d.moods),
      categories: parseRows(d.categories),
    }
  } catch (e) {
    console.error('[my_reading_profile]', e)
    return null
  }
})
