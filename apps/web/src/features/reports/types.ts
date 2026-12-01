// ชนิดข้อมูลของหน้า admin รีพอร์ต (รูปร่างตรงกับ jsonb ที่ admin_reports_queue คืนมา)

/** pending = ยังมีรีพอร์ตเปิดอยู่ · done = ปิดรีพอร์ตครบแล้ว */
export type RStatus = 'pending' | 'done'
export type RFilter = 'all' | 'flag' | 'hidden' | 'cleared'
/** การตัดสินที่ทำได้ ใช้ทั้งฝั่ง UI และ toast */
export type Kind = 'dismiss' | 'hide' | 'restore' | 'delete'

export type RTopic = { id: number; name_th: string; name_en: string; n: number }
export type RReason = { topic_id: number; reason: string; at: string }

export type RItem = {
  article_id: string
  slug: string
  title: string
  cover_path: string | null
  status: 'draft' | 'published' | 'hidden' | 'removed'
  visibility: string
  needs_review: boolean
  /** reported | url | long_number */
  review_reasons: string[]
  published_at: string | null
  deleted_at: string | null
  /** จำนวนผู้รีพอร์ตที่ไม่ซ้ำ (ไม่มี reporter_id ส่งมาฝั่ง client เด็ดขาด) */
  reporters: number
  new_reporters: number
  first_at: string
  last_at: string
  handled_at: string | null
  outcome: 'dismissed' | 'resolved' | null
  resolution: string | null
  handled_by: string | null
  author: { username: string; pen_name: string; published_count: number; hidden_count: number } | null
  topics: RTopic[]
  reasons: RReason[]
}

export type RErr =
  | 'forbidden' | 'not_found' | 'nothing' | 'not_hidden'
  | 'cannot_publish' | 'not_reported' | 'failed'
export type R = { ok: true } | { ok: false; error: RErr }
