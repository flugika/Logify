import { createClient } from '@/lib/supabase/server'
import type { Staff, SupportItem } from '../types'

/** คิวเรื่องที่ผู้ใช้ส่งมา (ไม่มีอีเมล/เนื้อหาเต็ม: ดึงตอนเปิดดูรายละเอียด) · deleted=true = ถังขยะ (admin เท่านั้น ตรวจใน RPC) */
export async function getSupportQueue(deleted = false): Promise<SupportItem[]> {
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_support_queue', { p_deleted: deleted })
  if (error) throw error
  return (data ?? []) as SupportItem[]
}

export async function getSupportStaff(): Promise<Staff[]> {
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_support_staff')
  if (error) throw error
  return (data ?? []) as Staff[]
}
