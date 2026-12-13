// ชนิดข้อมูลของระบบ error monitoring (แท็บ Errors ในหน้า admin/support)

export const ERROR_KINDS = ['server', 'client', 'action', 'api'] as const
export type ErrorKind = (typeof ERROR_KINDS)[number]
export const isErrorKind = (v: unknown): v is ErrorKind =>
  typeof v === 'string' && (ERROR_KINDS as readonly string[]).includes(v)

export const ERROR_STATUSES = ['new', 'ack', 'resolved', 'ignored'] as const
export type ErrorStatus = (typeof ERROR_STATUSES)[number]
export type ErrorTab = 'open' | 'resolved' | 'ignored'

/** new/ack = ยังเปิด · resolved · ignored */
export const errorTabOf = (s: ErrorStatus): ErrorTab =>
  s === 'resolved' ? 'resolved' : s === 'ignored' ? 'ignored' : 'open'

export type ErrorItem = {
  id: string
  kind: ErrorKind
  name: string | null
  message: string
  top_frame: string | null
  status: ErrorStatus
  count: number
  first_seen: string
  last_seen: string
  reopened_at: string | null
  last_url: string | null
  last_release: string | null
  last_locale: 'th' | 'en' | null
  /** 14 วันล่าสุด เก่า -> ใหม่ (วันสุดท้าย = วันนี้ UTC) */
  spark: number[]
}

export type ErrorOccurrence = {
  id: number
  at: string
  url: string | null
  locale: 'th' | 'en' | null
  release: string | null
  ua: string | null
  ctx: Record<string, string>
  user: { username: string; pen_name: string } | null
}

export type ErrorEvent = {
  id: number
  actor_name: string | null
  action: 'status' | 'note' | 'reopen'
  from_status: string | null
  to_status: string | null
  note: string | null
  at: string
}

export type ErrorDetailData = {
  item: ErrorItem
  stack: string | null
  occurrences: ErrorOccurrence[]
  events: ErrorEvent[]
}

export type ErrorErr = 'forbidden' | 'not_found' | 'bad_status' | 'note_required' | 'failed'
export type ER = { ok: true; item: ErrorItem } | { ok: false; error: ErrorErr }
export type ERDelete = { ok: true; id: string } | { ok: false; error: ErrorErr }

/** เกิดภายใน 1 ชั่วโมงล่าสุด = "กำลังเกิดอยู่" */
export const isLive = (i: Pick<ErrorItem, 'last_seen'>, now = Date.now()) => now - +new Date(i.last_seen) < 3_600_000
