import 'server-only'
import { getStripe } from '@/features/subscription/lib/stripe'
import { LOOKUP, PLAN_OPTIONS, type PlanOption } from './options'

export type PriceInfo = { id: string; amount: number; currency: string } // amount = หน่วยย่อย (สตางค์)
export type PlusPrices = Partial<Record<PlanOption, PriceInfo>>

// Price แทบไม่เปลี่ยน: เก็บในหน่วยความจำ 10 นาที (ราคาบนหน้าเว็บมาจาก Stripe ที่เดียว ไม่มีตัวเลขซ้ำในโค้ด)
const TTL_MS = 10 * 60_000
let cached: { at: number; value: PlusPrices } | null = null

export async function getPlusPrices(): Promise<PlusPrices> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value
  try {
    const res = await getStripe().prices.list({ lookup_keys: Object.values(LOOKUP), active: true, limit: 10 })
    const out: PlusPrices = {}
    for (const opt of PLAN_OPTIONS) {
      const p = res.data.find((x) => x.lookup_key === LOOKUP[opt])
      if (p && p.unit_amount != null) out[opt] = { id: p.id, amount: p.unit_amount, currency: p.currency }
    }
    cached = { at: Date.now(), value: out }
    return out
  } catch (e) {
    console.error('[getPlusPrices]', e)
    return cached?.value ?? {}
  }
}
