import { createClient } from '@/lib/supabase/server'

/** รหัสลิงก์สั้น: hex 8 ตัว */
export const SHARE_CODE_RE = /^[0-9a-f]{8}$/

/** เปิดลิงก์สั้น: ต้องเป็นของบทความ (slug) นี้และบทความยังเปิดสาธารณะ — ไม่ตรง = null */
export async function resolveShareLink(code: unknown, slug: string): Promise<{ query: string; sig: string | null } | null> {
    if (typeof code !== 'string' || !SHARE_CODE_RE.test(code)) return null
    const sb = await createClient()
    const { data, error } = await sb.rpc('resolve_share_link', { p_code: code, p_slug: slug })
    const row = Array.isArray(data) ? data[0] : data
    if (error || !row?.query) return null
    return { query: row.query as string, sig: (row.sig as string | null) ?? null }
}
