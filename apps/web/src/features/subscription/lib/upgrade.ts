import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Locale } from '@/lib/i18n'

/** หน้าสมัครสมาชิก (ยังไม่ได้สร้าง) แก้ path ตรงนี้เมื่อสร้างหน้า */
export const PLUS_PATH = 'plus'

/**
 * มีแพ็กเกจที่เปิดขายนอกเหนือจาก Free ไหม
 * RLS ของ plans ให้เห็นเฉพาะ is_active (creator_plus และ staff เริ่มต้นเป็น false) จึงถามด้วย client ปกติได้
 */
const paidPlanOnSale = cache(async (): Promise<boolean> => {
    const sb = await createClient()
    const { data, error } = await sb.from('plans').select('key').neq('key', 'free').limit(1)
    if (error) {
        console.error('[paidPlanOnSale]', error)
        return false
    }
    return (data?.length ?? 0) > 0
})

/** null = ยังไม่เปิดขาย (UI แสดง "เร็วๆ นี้" แทนปุ่มอัปเกรด) */
export async function getUpgradeHref(locale: Locale): Promise<string | null> {
    return (await paidPlanOnSale()) ? `/${locale}/${PLUS_PATH}` : null
}