// apps/web/src/lib/entitlements/index.ts  (แทนไฟล์ entitlements-index.ts ที่ส่งไปก่อนหน้า)
import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/auth/session'
import { isFeatureKey, type FeatureKey, type LimitKey } from './catalog'

export { FEATURES, isFeatureKey } from './catalog'
export type { FeatureKey, LimitKey } from './catalog'

type Entitlement = { enabled: boolean; value: unknown }
export type Entitlements = { plan: string; features: Partial<Record<FeatureKey, Entitlement>> }

const NONE: Entitlements = { plan: 'guest', features: {} }

/**
 * หนึ่ง round trip ต่อ request (React.cache) ทุก gate ใน request เดียวกันได้ผลชุดเดียวกัน
 * เรียก my_entitlements() ซึ่งใช้ auth.uid() ใน DB ไม่ส่ง user id จากฝั่งนี้
 * ถ้า RPC ล้มเหลวให้ fail closed (ไม่ได้สิทธิ์) ไม่ให้ผ่านโดยปริยาย
 */
export const getEntitlements = cache(async (): Promise<Entitlements> => {
    if (!(await getAuthUser())) return NONE
    const sb = await createClient()
    const { data, error } = await sb.rpc('my_entitlements')
    if (error || !(data as Partial<Entitlements> | null)?.features) {
        console.error('[getEntitlements]', error)
        return NONE
    }
    return data as Entitlements
})

export const hasFeature = async (key: FeatureKey) =>
    (await getEntitlements()).features[key]?.enabled === true

/** 0 = ไม่ได้สิทธิ์, -1 = ไม่จำกัด */
export async function featureLimit(key: LimitKey): Promise<number> {
    const f = (await getEntitlements()).features[key]
    return f?.enabled && typeof f.value === 'number' ? f.value : 0
}

/** เพิ่มได้อีกหนึ่งรายการไหม: withinLimit(await featureLimit('workspace.max_count'), count) */
export const withinLimit = (limit: number, used: number) => limit === -1 || used < limit

/**
 * สิทธิ์หลายตัวในครั้งเดียว เป็น boolean ล้วน ส่งลง client component ผ่าน props ได้
 *   const caps = await getCapabilities(['article.schedule', 'article.series'] as const)
 *   <WriteForm caps={caps} />
 */
export async function getCapabilities<K extends FeatureKey>(keys: readonly K[]): Promise<Record<K, boolean>> {
    const e = await getEntitlements()
    return Object.fromEntries(keys.map((k) => [k, e.features[k]?.enabled === true])) as Record<K, boolean>
}

export type GateResult =
    | { ok: true }
    | { ok: false; error: 'feature_required'; feature: FeatureKey }

/** ใช้ต้น server action ก่อนทำงานที่ต้องมีสิทธิ์ (DB ยังตรวจซ้ำอีกชั้นเสมอ) */
export async function requireFeature(key: FeatureKey): Promise<GateResult> {
    return (await hasFeature(key)) ? { ok: true } : { ok: false, error: 'feature_required', feature: key }
}

/** แปลง error ที่ DB โยนมา ('feature_required:<key>') กลับเป็น key */
export function featureFromDbError(message?: string): FeatureKey | null {
    const key = message?.match(/^feature_required:(.+)$/)?.[1]
    return key && isFeatureKey(key) ? key : null
}