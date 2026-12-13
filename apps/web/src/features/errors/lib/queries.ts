import { createClient } from '@/lib/supabase/server'
import type { ErrorItem } from '../types'

/** กลุ่ม error ทั้งหมด (ไม่มี stack: ดึงตอนเปิดดู) · admin เท่านั้น ตรวจใน RPC (_error_guard) */
export async function getErrorQueue(): Promise<ErrorItem[]> {
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_errors_queue')
  if (error) throw error
  return (data ?? []) as ErrorItem[]
}
