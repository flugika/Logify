// Central registry of notification types: adding a type = one entry here + messages in i18n/notifications.
// This file is pure (no server-only imports) so it works on server, client and cron.
import type { Locale } from '@/lib/i18n'

export type NotifType =
  | 'like' | 'follow'
  | 'music_approved' | 'music_rejected'
  | 'report_resolved' | 'article_hidden'
  | 'support_update' | 'sub_activated' | 'sub_past_due'

export type Tone = 'accent' | 'info' | 'success' | 'warning' | 'danger'
export type IconName = 'heart' | 'user' | 'music' | 'flag' | 'eye-off' | 'chat' | 'star' | 'card' | 'queue'

export type NotifActor = { id: string; pen_name: string; username: string }
export type NotifItem = {
  id: string
  type: NotifType
  count: number
  payload: Record<string, string | undefined>
  targetType: string | null
  targetId: string | null
  read: boolean
  at: string
  actors: NotifActor[]
}

type Def = {
  icon: IconName
  tone: Tone
  /** Delay before push (seconds). Must match the value the SQL trigger passes to _notify. 0 = immediate. */
  windowSec: number
  priority: 'low' | 'normal' | 'high'
  href: (n: NotifItem, locale: Locale) => string
}

const base = (l: Locale) => `/${l}`
const fallback = (l: Locale) => `${base(l)}/notifications`

export const NOTIF_REGISTRY: Record<NotifType, Def> = {
  like: {
    icon: 'heart', tone: 'danger', windowSec: 600, priority: 'low',
    href: (n, l) => (n.payload.slug ? `${base(l)}/a/${encodeURIComponent(n.payload.slug)}` : fallback(l)),
  },
  follow: {
    icon: 'user', tone: 'info', windowSec: 900, priority: 'low',
    href: (n, l) => (n.actors[0] ? `${base(l)}/u/${encodeURIComponent(n.actors[0].username)}` : fallback(l)),
  },
  music_approved: { icon: 'music', tone: 'success', windowSec: 0, priority: 'normal', href: (_, l) => `${base(l)}/music/suggest` },
  music_rejected: { icon: 'music', tone: 'warning', windowSec: 0, priority: 'normal', href: (_, l) => `${base(l)}/music/suggest` },
  report_resolved: { icon: 'flag', tone: 'info', windowSec: 0, priority: 'normal', href: (_, l) => fallback(l) },
  article_hidden: { icon: 'eye-off', tone: 'danger', windowSec: 0, priority: 'high', href: (_, l) => `${base(l)}/drafts` },
  support_update: { icon: 'chat', tone: 'info', windowSec: 0, priority: 'normal', href: (_, l) => fallback(l) },
  sub_activated: { icon: 'star', tone: 'success', windowSec: 0, priority: 'high', href: (_, l) => `${base(l)}/settings/plan` },
  sub_past_due: { icon: 'card', tone: 'danger', windowSec: 0, priority: 'high', href: (_, l) => `${base(l)}/settings/plan` },
}

export const NOTIF_TYPES = Object.keys(NOTIF_REGISTRY) as NotifType[]

/** Staff queues (live counts, no per-user rows). */
export type StaffKind =
  | 'music_pending' | 'reports_open' | 'support_new' | 'articles_review'
  | 'payments_attention' | 'music_unavailable' | 'errors_new'

export type StaffDef = { kind: StaffKind; admin: boolean; tone: Tone; href: ((l: Locale) => string) | null }

/** href = null -> no admin page yet; shown as a plain number (add href once the page exists). */
export const STAFF_QUEUES: StaffDef[] = [
  { kind: 'music_pending', admin: false, tone: 'accent', href: (l) => `/${l}/admin/music` },
  { kind: 'reports_open', admin: false, tone: 'danger', href: (l) => `/${l}/admin/reports` },
  { kind: 'support_new', admin: false, tone: 'info', href: (l) => `/${l}/admin/support` },
  // { kind: 'articles_review', admin: false, tone: 'warning', href: null },
  // { kind: 'payments_attention', admin: true, tone: 'danger', href: null },
  { kind: 'music_unavailable', admin: true, tone: 'warning', href: (l) => `/${l}/admin/music` },
  // error กลุ่มใหม่ (admin เท่านั้น): เปิดหน้า support ที่แท็บ Errors
  { kind: 'errors_new', admin: true, tone: 'danger', href: (l) => `/${l}/admin/support?v=errors` },
]

export type StaffCounts = Partial<Record<StaffKind, number>>

/** Raw RPC row (snake_case). Uncertain fields are optional and validated in toItem. */
export type NotifRow = {
  id: string
  type: string
  count?: number | null
  payload?: Record<string, unknown> | null
  target_type?: string | null
  target_id?: string | null
  read?: boolean | null
  at: string
  actors?: unknown
}

export const isNotifType = (t: string): t is NotifType =>
  Object.prototype.hasOwnProperty.call(NOTIF_REGISTRY, t)

const isActor = (a: unknown): a is NotifActor =>
  typeof a === 'object' && a !== null &&
  typeof (a as NotifActor).id === 'string' &&
  typeof (a as NotifActor).username === 'string' && (a as NotifActor).username !== '' &&
  typeof (a as NotifActor).pen_name === 'string'

/** Keep only string payload values (jsonb may contain numbers/objects). */
function cleanPayload(p: NotifRow['payload']): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  if (p && typeof p === 'object') {
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string') out[k] = v
  }
  return out
}

/** A count below 1 or non-finite is treated as 1. */
const cleanCount = (c: unknown) =>
  typeof c === 'number' && Number.isFinite(c) && c >= 1 ? Math.floor(c) : 1

export function toItem(r: NotifRow): NotifItem {
  return {
    id: r.id,
    type: r.type as NotifType, // unvalidated on purpose; use toItems() to drop unregistered types
    count: cleanCount(r.count),
    payload: cleanPayload(r.payload),
    targetType: r.target_type ?? null,
    targetId: r.target_id ?? null,
    read: !!r.read,
    at: r.at,
    actors: Array.isArray(r.actors) ? r.actors.filter(isActor) : [],
  }
}

/** Preferred entry point for lists: maps rows and drops types missing from the registry. */
export const toItems = (rows: NotifRow[]): NotifItem[] =>
  rows.filter((r) => isNotifType(r.type)).map(toItem)

export const hrefFor = (n: NotifItem, locale: Locale) =>
  isNotifType(n.type) ? NOTIF_REGISTRY[n.type].href(n, locale) : fallback(locale)
