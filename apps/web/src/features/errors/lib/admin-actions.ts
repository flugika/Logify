'use server'
import { revalidatePath } from 'next/cache'
import { requireModerator } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import type { ER, ERDelete, ErrorDetailData, ErrorErr, ErrorItem, ErrorStatus } from '../types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATUSES = ['new', 'ack', 'resolved', 'ignored']

// raise exception 'xxx' ใน SQL -> รหัสให้ UI เลือกข้อความตามภาษา
function mapError(e: { code?: string; message?: string }): ErrorErr {
  if (e.code === '42501') return 'forbidden'
  const m = e.message ?? ''
  if (m.includes('error_not_found')) return 'not_found'
  if (m.includes('bad_status')) return 'bad_status'
  if (m.includes('note_required')) return 'note_required'
  return 'failed'
}

const bad = { ok: false, error: 'not_found' } as const
const note = (s: string | undefined, n: number) => (s ?? '').trim().slice(0, n)

// ชั้นแรก: requireModerator() (notFound() ถ้าไม่ใช่ทีมงาน) · ชั้นจริง: _error_guard() ใน RPC = admin เท่านั้น
async function call<T>(fn: string, args: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: ErrorErr }> {
  await requireModerator()
  const sb = await createClient()
  const { data, error } = await sb.rpc(fn, args)
  if (error) {
    console.error(`[errors:${fn}]`, error)
    return { ok: false, error: mapError(error) }
  }
  revalidatePath('/[locale]/admin/support', 'page')
  return { ok: true, data: data as T }
}

async function item(fn: string, args: Record<string, unknown>): Promise<ER> {
  const r = await call<ErrorItem>(fn, args)
  return r.ok ? { ok: true, item: r.data } : r
}

export async function setErrorStatus(a: { id: string; status: ErrorStatus; note?: string }): Promise<ER> {
  if (!UUID.test(a.id) || !STATUSES.includes(a.status)) return bad
  return item('admin_errors_set_status', { p_id: a.id, p_status: a.status, p_note: note(a.note, 500) || null })
}

export async function addErrorNote(a: { id: string; note: string }): Promise<ER> {
  if (!UUID.test(a.id)) return bad
  return item('admin_errors_add_note', { p_id: a.id, p_note: note(a.note, 1000) })
}

/** ลบกลุ่มถาวร (ต้องมีเหตุผล) */
export async function deleteErrorGroup(a: { id: string; note: string }): Promise<ERDelete> {
  if (!UUID.test(a.id)) return bad
  const r = await call<{ id: string }>('admin_errors_delete', { p_id: a.id, p_note: note(a.note, 500) })
  return r.ok ? { ok: true, id: r.data.id } : r
}

/** เปิดดูรายละเอียด: อ่านอย่างเดียว ไม่เขียนอะไรลง DB */
export async function fetchErrorDetail(
  id: string,
): Promise<{ ok: true; data: ErrorDetailData } | { ok: false; error: ErrorErr }> {
  await requireModerator()
  if (!UUID.test(id)) return bad
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_errors_get', { p_id: id })
  if (error) {
    console.error('[errors:get]', error)
    return { ok: false, error: mapError(error) }
  }
  return { ok: true, data: data as ErrorDetailData }
}
