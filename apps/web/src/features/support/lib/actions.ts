'use server'
import { createHash, randomUUID } from 'node:crypto'
import { headers } from 'next/headers'
import { getAuthUser } from '@/lib/auth/session'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSupportKind, type SupportSubmitInput, type SupportSubmitResult } from '../types'
import { safeSlice } from '@/lib/safe-cut'

/**
 * ส่งเรื่องถึงทีมงาน (ต้องล็อกอิน)
 * - ผ่าน service_role เท่านั้น: RPC support_submit_svc ไม่เปิดให้ anon/authenticated ยิง REST ตรง (ตามแนว SEC P2)
 * - rate limit อยู่ใน DB (ต่อ IP / ผู้ใช้ / ทั้งระบบ) ที่นี่ทำแค่ honeypot + ทำความสะอาดข้อมูล
 * - ENV: SUPPORT_HASH_SALT (แนะนำ; ถ้าไม่ตั้งจะใช้ service key เป็นเกลือ)
 */

const THEMES = ['system', 'light', 'dark']
const REF_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

const cut = (v: unknown, n: number) => (typeof v === 'string' ? safeSlice(v.trim(), n) : '')

// บอทที่กรอก honeypot ได้เลขอ้างอิงปลอม (ไม่บอกว่าถูกจับได้)
function fakeRef() {
    const d = new Date()
    const yymm = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    let s = ''
    for (let i = 0; i < 4; i++) s += REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)]
    return `LG-${yymm}-${s}`
}

export async function submitSupport(input: SupportSubmitInput): Promise<SupportSubmitResult> {
    try {
        if (!input || typeof input !== 'object') return { ok: false, code: 'invalid' }
        if (cut(input.website, 200)) return { ok: true, ref: fakeRef() }

        const kind = input.kind
        const subject = cut(input.subject, 120)
        const body = cut(input.body, 4000)
        const locale = input.locale === 'en' ? 'en' : 'th'
        if (!isSupportKind(kind) || subject.length < 3 || body.length < 10) return { ok: false, code: 'invalid' }

        const user = await getAuthUser()
        if (!user) return { ok: false, code: 'login' }
        const email = user.email ?? null

        const h = await headers()
        const ip = (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? '').trim() || null

        // เก็บ IP เป็น hash เท่านั้น (ไม่เก็บ IP ดิบ)
        // ไม่มี salt = ไม่เก็บ IP เลย (hash เปล่าถอดย้อนได้)
        const salt = process.env.SUPPORT_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
        const ipHash = ip && salt ? createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32) : null

        // ข้อมูลเทคนิค: whitelist คีย์ + จำกัดความยาว (request_id ไว้เชื่อมกับ log ในอนาคต)
        const ctx: Record<string, string> = { request_id: randomUUID(), locale }
        if (input.attach) {
            const c = input.context ?? {}
            const from = cut(c.from, 300), viewport = cut(c.viewport, 20), theme = cut(c.theme, 10)
            const ua = cut(h.get('user-agent'), 300)
            if (from) ctx.from = from
            if (viewport) ctx.viewport = viewport
            if (THEMES.includes(theme)) ctx.theme = theme
            if (ua) ctx.ua = ua
        }

        const { data, error } = await createAdminClient().rpc('support_submit_svc', {
            p_user: user.id,
            p_kind: kind,
            p_subject: subject,
            p_body: body,
            p_email: email,
            p_locale: locale,
            p_context: ctx,
            p_ip_hash: ipHash,
        })
        if (error) {
            console.error('[support:submit]', error)
            return { ok: false, code: 'error' }
        }

        const d = data as { ok?: boolean; ref?: string; code?: string } | null
        if (d?.ok === true && typeof d.ref === 'string') return { ok: true, ref: d.ref }
        const code = d?.code === 'rate_limited' ? 'rate_limited' : d?.code === 'login' ? 'login' : d?.code === 'invalid' ? 'invalid' : 'error'
        return { ok: false, code }
    } catch (e) {
        console.error('[support:submit]', e)
        return { ok: false, code: 'error' }
    }
}
