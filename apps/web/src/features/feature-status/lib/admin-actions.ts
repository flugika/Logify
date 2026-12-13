'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth/guards'
import { STATUSES, type Status } from '@/lib/feature-status/catalog'

export type SetResult = { ok: true } | { ok: false; error: 'forbidden' | 'invalid' | 'failed' }
const KEY = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

/** เฉพาะ admin (ชั้นที่สอง: is_admin() ใน admin_set_feature_status) · บันทึกลง moderation_log ใน SQL */
export async function setFeatureStatus(a: {
    key: string; status: Status; reason?: string; until?: string | null
}): Promise<SetResult> {
    await requireAdmin()
    if (typeof a.key !== 'string' || !KEY.test(a.key) || !(STATUSES as readonly string[]).includes(a.status)) {
        return { ok: false, error: 'invalid' }
    }
    let until: string | null = null
    if (a.until) {
        const d = new Date(a.until)
        if (Number.isNaN(d.getTime())) return { ok: false, error: 'invalid' }
        until = d.toISOString()
    }
    const sb = await createClient()
    const { error } = await sb.rpc('admin_set_feature_status', {
        p_key: a.key, p_status: a.status, p_reason: (a.reason ?? '').slice(0, 200) || null, p_until: until,
    })
    if (error) {
        console.error('[setFeatureStatus]', error.message)
        return { ok: false, error: error.code === '42501' ? 'forbidden' : 'failed' }
    }
    revalidatePath('/', 'layout')
    return { ok: true }
}
