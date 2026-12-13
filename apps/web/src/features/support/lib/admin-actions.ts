'use server'
import { revalidatePath } from 'next/cache'
import { requireModerator } from '@/lib/auth/guards'
import { captureServerError } from '@/lib/errors/capture'
import { createClient } from '@/lib/supabase/server'
import type { SR, SupportDetailData, SupportErr, SupportItem, SupportStatus, SupportPriority } from '../types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATUSES = ['new', 'read', 'acknowledged', 'in_progress', 'resolved', 'wontfix', 'spam']
const PRIORITIES = ['low', 'normal', 'high']

// raise exception 'xxx' ใน SQL -> รหัสให้ UI เลือกข้อความตามภาษา
function mapError(e: { code?: string; message?: string }): SupportErr {
  if (e.code === '42501') return 'forbidden'
  const m = e.message ?? ''
  if (m.includes('ticket_not_found')) return 'not_found'
  if (m.includes('bad_status')) return 'bad_status'
  if (m.includes('bad_assignee')) return 'bad_assignee'
  if (m.includes('note_required')) return 'note_required'
  return 'failed'
}

/**
 * รหัสที่ UI ใช้ + บันทึกลง error monitor เฉพาะ "ความล้มเหลวที่ไม่คาดคิด" (failed)
 * forbidden / not_found / bad_* เป็นเรื่องปกติของการใช้งาน ไม่นับเป็น error ของระบบ
 */
async function failure(where: string, error: { code?: string; message?: string }): Promise<SupportErr> {
  const code = mapError(error)
  if (code === 'failed') await captureServerError(error, { kind: 'action', ctx: { where: `support:${where}` } })
  return code
}

const bad: SR = { ok: false, error: 'not_found' }
const note = (s: string | undefined, n: number) => (s ?? '').trim().slice(0, n)

// guard ที่นี่ที่เดียว (ชั้นที่สองคือ _support_guard() ใน RPC: moderator/admin และ admin เฉพาะลบ/กู้)
async function item(fn: string, args: Record<string, unknown>, valid = true): Promise<SR> {
  await requireModerator()
  if (!valid) return bad
  const sb = await createClient()
  const { data, error } = await sb.rpc(fn, args)
  if (error) {
    console.error(`[support:${fn}]`, error)
    return { ok: false, error: await failure(fn, error) }
  }
  if (data == null) {                       // ไม่มีแถวกลับมา ห้ามรายงานว่าสำเร็จ
    console.error(`[support:${fn}] no row returned`)
    return { ok: false, error: 'failed' }
  }
  revalidatePath('/[locale]/admin/support', 'page')
  return { ok: true, item: data as SupportItem }
}

export async function setSupportStatus(a: { id: string; status: SupportStatus; note?: string }): Promise<SR> {
  return item('admin_support_set_status', { p_id: a.id, p_status: a.status, p_note: note(a.note, 500) || null },
    UUID.test(a.id) && STATUSES.includes(a.status))
}

export async function setSupportPriority(a: { id: string; priority: SupportPriority }): Promise<SR> {
  if (!UUID.test(a.id) || !PRIORITIES.includes(a.priority)) return bad
  return item('admin_support_set_priority', { p_id: a.id, p_priority: a.priority })
}

/** assignee = null: ปล่อยเรื่อง */
export async function assignSupport(a: { id: string; assignee: string | null }): Promise<SR> {
  return item('admin_support_assign', { p_id: a.id, p_assignee: a.assignee },
    UUID.test(a.id) && (a.assignee === null || UUID.test(a.assignee)))
}

export async function addSupportNote(a: { id: string; note: string }): Promise<SR> {
  if (!UUID.test(a.id)) return bad
  return item('admin_support_add_note', { p_id: a.id, p_note: note(a.note, 1000) })
}

/** ย้ายไปถังขยะ: admin เท่านั้น (บังคับที่ SQL) */
export async function deleteSupport(a: { id: string; note: string }): Promise<SR> {
  if (!UUID.test(a.id)) return bad
  return item('admin_support_delete', { p_id: a.id, p_note: note(a.note, 500) })
}

export async function restoreSupport(a: { id: string }): Promise<SR> {
  if (!UUID.test(a.id)) return bad
  return item('admin_support_restore', { p_id: a.id })
}

/** ติ๊กว่าอ่านแล้ว: เรียกเมื่อผู้ใช้เปิดค้างไว้จริงเท่านั้น (ไม่เรียกตอนโหลดหน้า) */
export async function markSupportRead(id: string): Promise<SR> {
  if (!UUID.test(id)) return bad
  return item('admin_support_mark_read', { p_id: id })
}

/** แสดงอีเมลผู้ส่ง: กดเองเท่านั้น และถูกบันทึกในประวัติ */
export async function revealSupportEmail(
  id: string,
): Promise<{ ok: true; email: string | null } | { ok: false; error: SupportErr }> {
  await requireModerator()
  if (!UUID.test(id)) return { ok: false, error: 'not_found' }
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_support_reveal_email', { p_id: id })
  if (error) {
    console.error('[support:reveal]', error)
    return { ok: false, error: await failure('admin_support_reveal_email', error) }
  }
  return { ok: true, email: typeof data === 'string' ? data : null }
}

/** เปิดดูรายละเอียด: อ่านอย่างเดียว ไม่เขียนอะไรลง DB (ไม่เปลี่ยนสถานะ ไม่คืนอีเมล) */
export async function fetchSupportDetail(
  id: string,
): Promise<{ ok: true; data: SupportDetailData } | { ok: false; error: SupportErr }> {
  await requireModerator()
  if (!UUID.test(id)) return { ok: false, error: 'not_found' }
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_support_get', { p_id: id })
  if (error) {
    console.error('[support:get]', error)
    return { ok: false, error: await failure('admin_support_get', error) }
  }
  return { ok: true, data: data as SupportDetailData }
}
