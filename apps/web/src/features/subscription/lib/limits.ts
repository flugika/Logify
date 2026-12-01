import 'server-only'
import { cache } from 'react'
import { isFeatureKey } from '@/lib/entitlements/catalog'
import { serviceClient } from './service-client'
import type { Cell, PlanMatrix } from './plus-features'

type Emb = { key: string } | { key: string }[] | null
type Row = { enabled: boolean; value: unknown; plan: Emb; feature: Emb }
const one = (x: Emb) => (Array.isArray(x) ? x[0] ?? null : x)
const NO: Cell = { enabled: false, value: null }

/**
 * ตารางเทียบ Free กับ Plus จาก plan_features จริง (ตัวเลข limit ในหน้าสมัครจึงตรงกับที่ระบบบังคับใช้เสมอ ไม่ต้องแก้สองที่)
 * อ่านด้วย service role เพราะ RLS ของ plans ซ่อนแพ็กเกจที่ยังไม่เปิดขาย ล้มเหลว = {} (หน้ายังแสดงรายการฟีเจอร์ได้ แค่ไม่มีคอลัมน์ค่า)
 */
export const getPlanMatrix = cache(async (): Promise<PlanMatrix> => {
  try {
    const { data, error } = await serviceClient()
      .from('plan_features')
      .select('enabled,value,plan:plans!inner(key),feature:features!inner(key)')
      .in('plan.key', ['free', 'creator_plus'])
    if (error) throw error

    const out: PlanMatrix = {}
    for (const r of (data ?? []) as unknown as Row[]) {
      const plan = one(r.plan)?.key
      const key = one(r.feature)?.key
      if (!key || !isFeatureKey(key) || (plan !== 'free' && plan !== 'creator_plus')) continue
      const cell: Cell = { enabled: r.enabled === true, value: typeof r.value === 'number' ? r.value : null }
      const e = (out[key] ??= { free: NO, plus: NO })
      if (plan === 'free') e.free = cell
      else e.plus = cell
    }
    return out
  } catch (e) {
    console.error('[getPlanMatrix]', e)
    return {}
  }
})
