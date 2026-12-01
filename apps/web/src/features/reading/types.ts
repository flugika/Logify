export type AffinityRow = {
  slug: string
  token: string
  name_th: string
  name_en: string
  /** สัดส่วนระยะยาว 0–1 (ครึ่งชีวิต 60 วัน) */
  long: number
  /** สัดส่วน "ช่วงนี้" 0–1 (ครึ่งชีวิต 7 วัน) */
  recent: number
}

export type ReadingProfile = {
  personalize: boolean
  resetAt: string | null
  massLong: number
  massRecent: number
  articles30d: number
  completed30d: number
  /** มีข้อมูลพอให้แนะนำแบบเจาะจงแล้วหรือยัง (กำหนดใน DB: _reading_min_mass) */
  confident: boolean
  updatedAt: string | null
  moods: AffinityRow[]
  categories: AffinityRow[]
}

export type ReadingActionResult =
  | { ok: true }
  | { ok: false; code: 'login' | 'rate_limited' | 'error' }
