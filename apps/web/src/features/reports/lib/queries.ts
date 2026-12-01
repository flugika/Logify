import { createClient } from '@/lib/supabase/server'
import type { RItem, RStatus } from '../types'

/** คิวรีพอร์ตแบบรวมต่อบทความ (ไม่มี content: ดึงแยกตอนแอดมินกดดู) */
export async function getAdminReports(status: RStatus = 'pending'): Promise<RItem[]> {
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_reports_queue', { p_status: status })
  if (error) throw error
  return (data ?? []) as RItem[]
}
