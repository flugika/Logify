// ค่าคงที่ที่ client/server ใช้ร่วมกัน (ห้าม import server-only ที่นี่)
export const PLAN_KEY = 'creator_plus'

export const PLAN_OPTIONS = ['card_month', 'card_year', 'promptpay_month', 'promptpay_year'] as const
export type PlanOption = (typeof PLAN_OPTIONS)[number]
export const isPlanOption = (v: unknown): v is PlanOption =>
  typeof v === 'string' && (PLAN_OPTIONS as readonly string[]).includes(v)

/** Stripe lookup_key ของแต่ละราคา (สร้างโดย scripts/stripe-setup.mjs) โค้ดหา Price ด้วย key นี้ ไม่ต้องคัดลอก price id ใส่ env */
export const LOOKUP: Record<PlanOption, string> = {
  card_month: 'plus_monthly_card',
  card_year: 'plus_yearly_card',
  promptpay_month: 'plus_month_promptpay',
  promptpay_year: 'plus_year_promptpay',
}

/** PromptPay จ่ายครั้งเดียว: ได้กี่เดือน (ฝั่ง server กำหนดเอง ไม่เชื่อค่าจาก client/metadata ตัวเลข) */
export const PROMPTPAY_MONTHS = { promptpay_month: 1, promptpay_year: 12 } as const

export const PROVIDER_CARD = 'stripe'
export const PROVIDER_PROMPTPAY = 'stripe_promptpay'
