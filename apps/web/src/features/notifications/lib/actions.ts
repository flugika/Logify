'use server'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/auth/session'
import { getStaffCounts, listNotifications, type NotifPage } from './queries'
import type { StaffCounts } from './registry'
import { isAllowedPushEndpoint, isValidPushKeys } from './push-endpoint'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMPTY: NotifPage = { items: [], unread: 0, hasMore: false }

const clampLimit = (raw: unknown, def = 20, max = 50) => {
  if (raw == null) return def
  const n = Number(raw)
  return Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), max) : def
}

/** ใช้ทั้ง refresh, โหลดเพิ่ม และ realtime refetch */
export async function fetchNotifications(o: { limit?: number; before?: string | null; unreadOnly?: boolean } = {}): Promise<NotifPage> {
  if (!(await getAuthUser())) return EMPTY
  return listNotifications({ limit: clampLimit(o.limit), before: o.before, unreadOnly: o.unreadOnly })
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (!Array.isArray(ids)) return
  const clean = ids.filter((i) => typeof i === 'string' && UUID.test(i)).slice(0, 100)
  if (!clean.length) return
  const sb = await createClient()
  await sb.rpc('notif_mark_read', { p_ids: clean })
}

export async function markAllNotificationsRead(): Promise<void> {
  const sb = await createClient()
  await sb.rpc('notif_mark_all_read')
}

export async function fetchStaffCounts(): Promise<StaffCounts> {
  return getStaffCounts() // DB เป็นคนตัดสินว่า role นี้เห็นอะไร
}

export type Pref = { type: string; in_app: boolean; push: boolean }
export async function getNotificationPrefs(): Promise<Pref[]> {
  const sb = await createClient()
  const { data } = await sb.rpc('notif_prefs_get')
  return (data ?? []) as Pref[]
}
export async function setNotificationPref(type: string, inApp: boolean, push: boolean): Promise<boolean> {
  const sb = await createClient()
  const { error } = await sb.rpc('notif_pref_set', { p_type: type, p_in_app: inApp, p_push: push })
  return !error
}

export async function savePushSubscription(s: { endpoint: string; p256dh: string; auth: string; ua?: string }): Promise<boolean> {
  // the server later POSTs to this URL: refuse anything that is not a known push service (the DB checks again)
  if (!isAllowedPushEndpoint(s?.endpoint) || !isValidPushKeys(s?.p256dh, s?.auth)) return false
  const sb = await createClient()
  const { error } = await sb.rpc('push_subscribe', { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_ua: s.ua ?? null })
  return !error
}
export async function removePushSubscription(endpoint: string): Promise<void> {
  const sb = await createClient()
  await sb.rpc('push_unsubscribe', { p_endpoint: endpoint })
}
