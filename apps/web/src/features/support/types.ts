// ชนิดข้อมูลของระบบ support (ฟอร์มผู้ใช้ + กล่องข้อความของทีมงาน)

export const SUPPORT_KINDS = ['bug', 'feedback', 'question', 'billing'] as const
export type SupportKind = (typeof SUPPORT_KINDS)[number]
export const isSupportKind = (v: unknown): v is SupportKind =>
  typeof v === 'string' && (SUPPORT_KINDS as readonly string[]).includes(v)

export const SUPPORT_STATUSES = ['new', 'read', 'acknowledged', 'in_progress', 'resolved', 'wontfix', 'spam'] as const
export type SupportStatus = (typeof SUPPORT_STATUSES)[number]
export type SupportPriority = 'low' | 'normal' | 'high'
export type SupportTab = 'inbox' | 'progress' | 'done' | 'trash'

/** แท็บของสถานะ: new/read = ใหม่ · acknowledged/in_progress = กำลังดำเนินการ · ที่เหลือ = ปิดแล้ว */
export const tabOf = (s: SupportStatus): Exclude<SupportTab, 'trash'> =>
  s === 'acknowledged' || s === 'in_progress' ? 'progress'
    : s === 'resolved' || s === 'wontfix' || s === 'spam' ? 'done'
      : 'inbox'

/** แถวในคิว (ไม่มีอีเมล/เนื้อหาเต็ม: ดึงตอนเปิดดูรายละเอียดเท่านั้น) */
export type SupportItem = {
  id: string
  ref: string
  kind: SupportKind
  subject: string
  preview: string
  status: SupportStatus
  priority: SupportPriority
  assignee_id: string | null
  assignee_name: string | null
  has_user: boolean
  created_at: string
  updated_at: string
  read_at: string | null
  handled_at: string | null
  deleted_at: string | null
}

export type SupportEvent = {
  id: number
  actor_name: string | null
  action: 'created' | 'read' | 'view' | 'status' | 'priority' | 'assign' | 'note' | 'delete' | 'restore'
  from_status: string | null
  to_status: string | null
  note: string | null
  at: string
}

export type SupportDetailData = {
  item: SupportItem
  body: string
  /** อีเมลไม่ถูกส่งมากับรายละเอียด: ต้องกด "แสดงอีเมล" (บันทึกประวัติ) */
  has_email: boolean
  locale: 'th' | 'en'
  context: Record<string, string>
  author: { username: string; pen_name: string } | null
  events: SupportEvent[]
}

export type Staff = { id: string; pen_name: string; role: 'moderator' | 'admin' }

export type SupportErr = 'forbidden' | 'not_found' | 'bad_status' | 'bad_assignee' | 'note_required' | 'failed'
export type SR = { ok: true; item: SupportItem } | { ok: false; error: SupportErr }

// ---- ฟอร์มของผู้ใช้ ----
export type SupportSubmitInput = {
  kind: string
  subject: string
  body: string
  locale: string
  attach: boolean
  context?: { from?: string; viewport?: string; theme?: string }
  /** honeypot: คนจริงไม่เห็นช่องนี้ ต้องว่างเสมอ */
  website?: string
}
export type SupportSubmitError = 'login' | 'invalid' | 'rate_limited' | 'error'
export type SupportSubmitResult = { ok: true; ref: string } | { ok: false; code: SupportSubmitError }