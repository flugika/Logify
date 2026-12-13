'use server'
import { requireModerator } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { isApiWindow, type ApiSummary, type MonErr, type TailLine } from '../types'

// ชั้นแรก requireModerator() (notFound ถ้าไม่ใช่ทีมงาน) · ชั้นจริง _error_guard() ใน RPC = admin เท่านั้น
function mapError(e: { code?: string; message?: string }): MonErr {
  if (e.code === '42501') return 'forbidden'
  const m = e.message ?? ''
  // ยังไม่ได้รัน migration 20261207000000_api_monitoring.sql
  if (e.code === '42883' || e.code === 'PGRST202' || m.includes('Could not find the function') || m.includes('does not exist')) return 'not_ready'
  return 'failed'
}

export async function fetchApiSummary(minutes: number): Promise<{ ok: true; data: ApiSummary } | { ok: false; error: MonErr }> {
  await requireModerator()
  if (!isApiWindow(minutes)) return { ok: false, error: 'bad_window' }
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_api_summary', { p_minutes: minutes })
  if (error) {
    console.error('[monitor:api_summary]', error)
    return { ok: false, error: mapError(error) }
  }
  return { ok: true, data: data as ApiSummary }
}

/** after = id ล่าสุดที่เห็นแล้ว (0 = ขอ 100 บรรทัดล่าสุด) */
export async function fetchErrorTail(after: number): Promise<{ ok: true; lines: TailLine[] } | { ok: false; error: MonErr }> {
  await requireModerator()
  const a = Number.isFinite(after) && after > 0 ? Math.floor(after) : 0
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_errors_tail', { p_after: a, p_limit: 100 })
  if (error) {
    console.error('[monitor:tail]', error)
    return { ok: false, error: mapError(error) }
  }
  return { ok: true, lines: (data ?? []) as TailLine[] }
}
