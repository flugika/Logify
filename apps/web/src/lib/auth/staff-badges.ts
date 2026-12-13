import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

/**
 * ตัวเลขบนเมนูทีมงาน (key ตรงกับ id ใน lib/nav.ts)
 * เรียกเฉพาะเมื่อผู้ใช้เป็น moderator/admin (TopBar เช็ก) · cache ต่อ request · ล้มเหลว = 0 ไม่ให้หน้าพัง
 */
export const getStaffBadges = cache(async (): Promise<Record<string, number>> => {
  try {
    const sb = await createClient()
    const [reports, support] = await Promise.all([
      sb.rpc('admin_reports_open_count'),
      sb.rpc('admin_support_counts'),
    ])
    const sup = Number((support.data as { new?: number } | null)?.new ?? 0)
    return {
      reports: typeof reports.data === 'number' ? reports.data : 0,
      support: Number.isFinite(sup) ? sup : 0,
    }
  } catch {
    return { reports: 0, support: 0 }
  }
})
