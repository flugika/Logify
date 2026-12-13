import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { toItems, type NotifItem, type NotifRow, type StaffCounts } from './registry'

export type NotifPage = { items: NotifItem[]; unread: number; hasMore: boolean }

export async function listNotifications(opts: { limit?: number; before?: string | null; unreadOnly?: boolean } = {}): Promise<NotifPage> {
  const sb = await createClient()
  const { data, error } = await sb.rpc('notif_list', {
    p_limit: opts.limit ?? 20, p_before: opts.before ?? null, p_unread: opts.unreadOnly ?? false,
  })
  if (error) console.error('[listNotifications]', error)
  if (error || !data) return { items: [], unread: 0, hasMore: false }
  const d = data as { items: unknown[]; unread: number; has_more: boolean }
  return { items: toItems((d.items ?? []) as NotifRow[]), unread: d.unread ?? 0, hasMore: !!d.has_more }
}

/** cache ต่อ request (TopBar เรียกทุกหน้า) · พังแล้วคืน 0 ห้ามทำให้หน้าล่ม */
export const getUnreadCount = cache(async (): Promise<number> => {
  try {
    const sb = await createClient()
    const { data } = await sb.rpc('notif_unread_count')
    return typeof data === 'number' && Number.isFinite(data) ? data : 0
  } catch { return 0 }
})

export async function getStaffCounts(): Promise<StaffCounts> {
  try {
    const sb = await createClient()
    const { data } = await sb.rpc('staff_queue_counts')
    return (data ?? {}) as StaffCounts
  } catch { return {} }
}
