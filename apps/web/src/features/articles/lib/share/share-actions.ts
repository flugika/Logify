'use server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUserId } from '@/lib/auth/session'
import { getArticle } from '@/lib/data'
import { anyPlus, ogQuery, parseOptions, plusUsed, styleFromQuery, styleQuery } from './share-options'
import { featureFromDbError } from '@/lib/entitlements'
import { disabledKeyFromDbError } from '@/lib/feature-status/catalog'
import { getShareEntitlements } from './share-entitlement'
import { signCard } from './share-sign'
import { actorKey, rateHit } from './share-actor'
import { safeSlice } from '@/lib/safe-cut'

export type ShareAction = 'link' | 'card_share' | 'download'
const ACTIONS: ReadonlySet<string> = new Set(['link', 'card_share', 'download'])
const KINDS = new Set(['square', 'p45', 'p34', 'story', 'l43'])
const LAYOUTS = new Set(['quote', 'record', 'paper', 'chat', 'polaroid'])

/**
 * บันทึกการแชร์/ดาวน์โหลด (เรียกหลังทำสำเร็จจริง)
 * ตัวตนผู้กด: ล็อกอิน = user id (DB ใช้ auth.uid() เอง) / ไม่ล็อกอิน = แฮชของ IP+UA+salt (ไม่เก็บ IP ดิบ)
 * การกันนับซ้ำอยู่ที่ DB (unique: บทความ × คน × การกระทำ × วัน) จึงกดกี่ครั้ง/เปิดกี่แท็บก็นับครั้งเดียว
 */
export async function trackShare(
    articleId: string, action: ShareAction, meta?: { kind?: string; layout?: string },
): Promise<{ ok: boolean; counted?: boolean }> {
    if (typeof articleId !== 'string' || !/^[0-9a-f-]{36}$/i.test(articleId) || !ACTIONS.has(action)) return { ok: false }
    const actor = await actorKey()
    if (await rateHit('track', actor)) return { ok: false } // ยิงถี่ผิดปกติ: เงียบ ๆ ไม่นับ/ไม่ลง DB
    const safe: Record<string, string> = {}
    if (meta?.kind && KINDS.has(meta.kind)) safe.kind = meta.kind
    if (meta?.layout && LAYOUTS.has(meta.layout)) safe.layout = meta.layout

    const { data, error } = await createAdminClient().rpc('record_share_svc', {
        p_user: await getCurrentUserId(), p_article_id: articleId, p_action: action, p_actor: actor, p_meta: safe,
    })
    if (error) { console.error('[trackShare]', error.message); return { ok: false } }
    return { ok: true, counted: data === true }
}

/**
 * สร้างลิงก์สั้นที่จำท่อนที่เลือก (?c=xxxxxxxx) ใช้ตอนกดคัดลอกลิงก์
 * ตัวเลือก/ช่วงเดิมได้ลิงก์เดิม; พื้นหลังสีเอง (Plus): ออกลายเซ็นให้เฉพาะผู้มีสิทธิ์ ไม่มีลายเซ็น = รูปพรีวิวใช้พื้น mood แทน
 * disabled = สวิตช์ share.link ถูกปิด (feature_status) UI แสดงข้อความ "ปิดปรับปรุงชั่วคราว"
 */
export async function createShareLink(slug: string, query: string): Promise<{ code: string | null; limited?: boolean; disabled?: boolean }> {
    if (typeof slug !== 'string' || typeof query !== 'string' || query.length > 900) return { code: null }
    if (await rateHit('link')) return { code: null, limited: true }
    const a = await getArticle(slug)
    if (!a) return { code: null }
    const o = parseOptions(new URLSearchParams(query))
    if (o.e < o.s) return { code: null }
    // ลายเซ็นออกให้เฉพาะเมื่อผู้สร้างมีสิทธิ์ครบทุกฟีเจอร์ Plus ที่ใช้ในการ์ดนี้ (crawler ไม่ล็อกอิน จึงเช็กสิทธิ์สดตอนเปิดรูปไม่ได้)
    const use = plusUsed(o), ent = await getShareEntitlements()
    const entitled = (!use.customBg || ent.customBg) && (!use.layouts || ent.layouts) && (!use.multi || ent.multi)
    const sig = anyPlus(use) && entitled ? signCard(slug, o) : null
    const { data, error } = await createAdminClient().rpc('create_share_link_svc', {
        p_user: await getCurrentUserId(), p_article_id: a.id, p_query: ogQuery(o), p_actor: await actorKey(), p_sig: sig,
    })
    if (error) {
        if (disabledKeyFromDbError(error.message)) return { code: null, disabled: true }
        console.error('[createShareLink]', error.message)
        return { code: null }
    }
    return { code: typeof data === 'string' ? data : null }
}

export type ShareStats = {
    totals: Partial<Record<ShareAction, { events: number; people: number }>>
    days: { day: string; link: number; card_share: number; download: number }[]
}

/** สถิติสำหรับผู้เขียน (DB ตรวจว่าเป็นเจ้าของบทความ — คนอื่นได้ null) */
export async function getShareStats(articleId: string): Promise<ShareStats | null> {
    if (typeof articleId !== 'string' || !/^[0-9a-f-]{36}$/i.test(articleId)) return null
    const sb = await createClient()
    const { data, error } = await sb.rpc('share_stats', { p_article_id: articleId })
    if (error) { console.error('[getShareStats]', error.message); return null }
    return (data as ShareStats | null) ?? null
}

/* ---------- พรีเซ็ตสไตล์ของตัวเอง (Plus: share.presets) ---------- */
export type SharePreset = { id: string; name: string; q: string }
export type PresetResult = { ok: true; preset: SharePreset } | { ok: false; error: 'plus' | 'auth' | 'limit' | 'invalid' | 'failed' }
const MAX_PRESETS = 12 // ไฟล์ "use server" export ได้เฉพาะ async function (และ type)

export async function listSharePresets(): Promise<SharePreset[]> {
    if (!(await getShareEntitlements()).presets) return []
    const sb = await createClient()
    const { data, error } = await sb.from('share_presets').select('id, name, q').order('created_at', { ascending: true }).limit(MAX_PRESETS)
    if (error) { console.error('[listSharePresets]', error.message); return [] }
    return (data ?? []) as SharePreset[]
}

/** บันทึกเฉพาะ "สไตล์" (ไม่รวมท่อนที่เลือก) — query ถูกล้างผ่าน parseOptions ก่อนเก็บเสมอ */
export async function saveSharePreset(name: string, query: string): Promise<PresetResult> {
    const label = typeof name === 'string' ? safeSlice(name.trim().replace(/\s+/g, ' '), 24) : ''
    if (!label || typeof query !== 'string' || query.length > 900) return { ok: false, error: 'invalid' }
    if (!(await getCurrentUserId())) return { ok: false, error: 'auth' }
    if (!(await getShareEntitlements()).presets) return { ok: false, error: 'plus' }
    if (await rateHit('preset')) return { ok: false, error: 'failed' }
    const q = styleQuery(styleFromQuery(query))
    const sb = await createClient()
    const { data, error } = await sb.rpc('save_share_preset', { p_name: label, p_q: q })
    if (error) {
        if (/preset_limit/.test(error.message)) return { ok: false, error: 'limit' }
        if (featureFromDbError(error.message)) return { ok: false, error: 'plus' }
        console.error('[saveSharePreset]', error.message)
        return { ok: false, error: 'failed' }
    }
    return typeof data === 'string' ? { ok: true, preset: { id: data, name: label, q } } : { ok: false, error: 'failed' }
}

export async function deleteSharePreset(id: string): Promise<boolean> {
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return false
    const sb = await createClient()
    const { error } = await sb.rpc('delete_share_preset', { p_id: id })
    if (error) { console.error('[deleteSharePreset]', error.message); return false }
    return true
}
