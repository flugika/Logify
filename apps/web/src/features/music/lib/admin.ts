'use server'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireModerator } from '@/lib/auth/guards'
import { Sug } from '../types'
import { QueueStatus, getAdminQueue } from './queries'

type R = { ok: true } | { ok: false; error: string }
type Hook = { start: number; end: number; label: string }

// กติกา hook 5-60 วินาที (ให้ตรงกับ hook-limits.ts และ DB: DB-INT-06). DB ยังเป็นด่านสุดท้าย
const MIN_HOOK_MS = 5_000
const MAX_HOOK_MS = 60_000
const validRange = (start: number, end: number) =>
  Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end - start >= MIN_HOOK_MS && end - start <= MAX_HOOK_MS

/** mood id ต้องเป็นจำนวนเต็มบวก ไม่ซ้ำ 1-3 ตัว ไม่งั้น null */
const cleanMoods = (m: unknown): number[] | null => {
  if (!Array.isArray(m)) return null
  const ids = Array.from(new Set(m.map(Number)))
  if (!ids.every((i) => Number.isInteger(i) && i > 0)) return null
  return ids.length >= 1 && ids.length <= 3 ? ids : null
}

// เรียก RPC โดยไม่ revalidate (ใช้ในลูปได้) — guard moderator อยู่ที่นี่ที่เดียว
async function callRpc(fn: string, args: Record<string, unknown>): Promise<R> {
  await requireModerator() // notFound() ถ้าไม่ใช่ mod
  const sb = await createClient()
  const { error } = await sb.rpc(fn, args)
  if (error) {
    console.error(`[admin:${fn}]`, error)
    return { ok: false, error: error.code === '42501' ? 'Admin only' : 'rpc_failed' }
  }
  return { ok: true }
}

const revalidateAdmin = () => revalidatePath('/[locale]/admin/music', 'page')

// action ที่เปลี่ยนเพลง/ฮุค/ชื่อ/สถานะ ซึ่งกระทบเพลงประจำวันบนหน้า feed
// (ถ้าอัปเป็น Next 16 ต้องส่งอาร์กิวเมนต์ที่สองให้ revalidateTag เช่น 'max')
const VINYL_FNS = new Set([
  'admin_approve_suggestion_hooks',
  'admin_save_clip',
  'admin_update_track_meta',
  'admin_set_track_enabled',
  'admin_delete_tracks',
])

async function rpc(fn: string, args: Record<string, unknown>): Promise<R> {
  const r = await callRpc(fn, args)
  if (r.ok) {
    revalidateAdmin()
    if (VINYL_FNS.has(fn)) revalidateTag('daily-vinyl')
  }
  return r
}

const clipArgs = (trackId: string, clipId: string | null, h: Hook, isDefault: boolean) => ({
  p_track: trackId, p_clip: clipId, p_start: Math.round(h.start), p_end: Math.round(h.end),
  p_label: h.label, p_default: isDefault,
})

export async function approveSuggestion(a: {
  id: string; videoId: string; moods: number[]; title: string; artist: string; hooks: Hook[]
}): Promise<R> {
  if (!Array.isArray(a.hooks) || !a.hooks.length) return { ok: false, error: 'No hook' }
  const hooks = a.hooks.map((h) => ({ start: Math.round(h?.start), end: Math.round(h?.end), label: h?.label }))
  if (!hooks.every((h) => validRange(h.start, h.end))) return { ok: false, error: 'Invalid hook' }
  const moods = cleanMoods(a.moods)
  if (!moods) return { ok: false, error: 'Pick 1-3 moods' }
  if (typeof a.title !== 'string' || !a.title.trim()) return { ok: false, error: 'Title required' }
  // atomic: อนุมัติ + ฮุคทั้งหมดใน transaction เดียวที่ DB (ดู migration 20261024000002)
  return rpc('admin_approve_suggestion_hooks', {
    p_id: a.id,
    p_hooks: hooks,
    p_mood_ids: moods,
    p_title: a.title,
    p_artist: a.artist,
  })
}

export async function rejectSuggestion(id: string, reason: string) {
  return rpc('admin_reject_suggestion', { p_id: id, p_reason: reason })
}

export async function saveClip(a: { trackId: string; clipId: string | null; start: number; end: number; label: string; isDefault: boolean }): Promise<R> {
  if (!validRange(Math.round(a.start), Math.round(a.end))) return { ok: false, error: 'Invalid range' }
  return rpc('admin_save_clip', clipArgs(a.trackId, a.clipId, a, a.isDefault))
}

// แก้ชื่อ / ศิลปิน / อารมณ์ ของเพลงในคลัง (ดู migration 20261113000002)
export async function updateTrackMeta(a: { trackId: string; title: string; artist: string; moods: number[] }): Promise<R> {
  const title = a.title.trim()
  const moods = cleanMoods(a.moods)
  if (!title) return { ok: false, error: 'Title required' }
  if (!moods) return { ok: false, error: 'Pick 1-3 moods' }
  return rpc('admin_update_track_meta', {
    p_track: a.trackId, p_title: title, p_artist: a.artist.trim(), p_mood_ids: moods,
  })
}

export async function setTrackEnabled(a: { trackId: string; enabled: boolean }) {
  return rpc('admin_set_track_enabled', { p_track: a.trackId, p_enabled: a.enabled })
}

export async function deleteTracks(ids: string[]): Promise<R> {
  if (!ids.length) return { ok: true }
  return rpc('admin_delete_tracks', { p_ids: ids })
}

export async function fetchQueue(status: QueueStatus): Promise<Sug[]> {
  await requireModerator()
  return getAdminQueue(status)
}