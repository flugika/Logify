import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUserId } from '@/lib/auth/session'
import { actorKey, rateHit } from '@/features/articles/lib/share/share-actor'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|curl|wget|python-requests|axios|go-http/i
const done = () => new Response(null, { status: 204 }) // ตอบเหมือนกันเสมอ ไม่บอกผลนับ/ไม่นับ

/** รับจาก ViewTracker (sendBeacon): { id, d: dwell ms, s: scroll % } */
export async function POST(req: Request) {
    const ua = req.headers.get('user-agent') ?? ''
    if (!ua || BOT.test(ua)) return done()

    const raw = await req.text()
    if (raw.length > 300) return done()
    let b: unknown
    try { b = JSON.parse(raw) } catch { return done() }
    if (!b || typeof b !== 'object') return done()
    const { id, d, s } = b as Record<string, unknown>
    if (typeof id !== 'string' || !UUID.test(id) || typeof d !== 'number' || typeof s !== 'number'
        || !Number.isFinite(d) || !Number.isFinite(s)) return done()

    const actor = await actorKey()
    if (await rateHit('view', actor)) return done()

    // บันทึกผ่าน service role พร้อมตัวตนที่ยืนยันกับ Supabase Auth แล้ว (client ยิง RPC นี้ตรงไม่ได้อีก)
    const uid = await getCurrentUserId()
    const { error } = await createAdminClient().rpc('record_view_svc', {
        p_user: uid,
        p_article_id: id,
        p_actor: actor,
        p_dwell_ms: Math.min(Math.max(Math.round(d), 0), 1_800_000),
        p_scroll_pct: Math.min(Math.max(Math.round(s), 0), 100),
    })
    if (error) console.error('[record_view]', error.message)
    return done()
}
