import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { NotLive, StatusMap } from './catalog'

export * from './catalog'

/** map ของ key ที่ไม่ live (หนึ่ง round trip ต่อ request) ล้มเหลว = {} (fail open) */
export const getStatusMap = cache(async (): Promise<StatusMap> => {
    try {
        const sb = await createClient()
        const { data, error } = await sb.rpc('feature_status_public')
        if (error || !data || typeof data !== 'object') { if (error) console.error('[feature_status]', error.message); return {} }
        const out: StatusMap = {}
        for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
            if (v === 'coming_soon' || v === 'off') out[k] = v
        }
        return out
    } catch (e) { console.error('[feature_status]', e); return {} }
})

export const statusOf = async (key: string): Promise<NotLive | 'live'> => (await getStatusMap())[key] ?? 'live'
export const isLive = async (key: string) => (await statusOf(key)) === 'live'

/** ใช้ต้น server action (DB guard ยังตรวจซ้ำ) */
export async function requireLive(key: string) {
    const s = await statusOf(key)
    return s === 'live' ? ({ ok: true } as const) : ({ ok: false, error: 'feature_disabled', feature: key, status: s } as const)
}
