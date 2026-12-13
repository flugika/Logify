import { NextResponse } from 'next/server'
import { serviceClient } from '@/features/subscription/lib/service-client'
import { sendPush } from '@/features/notifications/lib/push'
import { NOTIF_REGISTRY, hrefFor, type NotifItem, type NotifType, type StaffKind } from '@/features/notifications/lib/registry'
import { describe } from '@/lib/i18n/notifications/notifications'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { timingSafeEqual } from 'node:crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Claimed = { id: string; recipient_id: string; type: NotifType; count: number; payload: Record<string, string>; target_id: string | null; actor_name: string | null }
type StaffHit = { kind: StaffKind; count: number; new: number; audience: 'admin' | 'moderator' }
type Job = { user: string; prefType: string; urgent: boolean; build: (l: Locale) => { title: string; body: string; url: string; tag: string } }

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const a = Buffer.from(req.headers.get('authorization') ?? '')
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function run(req: Request) {
  if (!authorized(req)) return new NextResponse('forbidden', { status: 403 })

  const sb = serviceClient()
  const [claimed, staff] = await Promise.all([
    sb.rpc('notif_push_claim', { p_limit: 200 }),
    sb.rpc('staff_push_collect'),
  ])
  // claim ล้ม = ยังไม่ได้อะไรมาส่ง: ตอบ 5xx ให้ cron/monitor เห็น (ไม่ใช่ { sent: 0 } เงียบๆ)
  if (claimed.error) {
    console.error('[dispatch-push] claim failed', claimed.error.message)
    return NextResponse.json({ error: 'claim failed' }, { status: 500 })
  }
  // staff ล้ม = ข้ามเฉพาะแจ้งเตือนทีมงานรอบนี้ ของผู้ใช้ยังส่งต่อ
  if (staff.error) console.error('[dispatch-push] staff collect failed', staff.error.message)
  const rows = ((claimed.data ?? []) as Claimed[])
  const hits = ((staff.error ? [] : staff.data ?? []) as StaffHit[])
  const jobs: Job[] = []

  for (const r of rows) {
    const def = NOTIF_REGISTRY[r.type]
    if (!def) continue
    jobs.push({
      user: r.recipient_id, prefType: r.type, urgent: def.priority === 'high',
      build: (l) => {
        const item: NotifItem = { id: r.id, type: r.type, count: r.count, payload: r.payload, targetType: null, targetId: r.target_id, read: false, at: '', actors: [] }
        return { title: getT(l).noti.title, body: describe(l, { type: r.type, count: r.count, payload: r.payload, actorName: r.actor_name }), url: hrefFor(item, l), tag: `n-${r.type}-${r.id.slice(0, 8)}` }
      },
    })
  }

  for (const h of hits) {
    const roles = h.audience === 'admin' ? ['admin'] : ['moderator', 'admin']
    const { data: people } = await sb.from('users').select('id').in('role', roles).is('deleted_at', null)
    for (const p of people ?? []) {
      jobs.push({
        user: p.id as string, prefType: 'staff_queue', urgent: false,
        build: (l) => ({ title: getT(l).noti.staff.pushTitle, body: getT(l).noti.staff.pushBody(getT(l).noti.staff.kinds[h.kind], h.count, h.new), url: `/${l}/admin`, tag: `q-${h.kind}` }),
      })
    }
  }
  if (!jobs.length) return NextResponse.json({ sent: 0 })

  const ids = [...new Set(jobs.map((j) => j.user))]
  const [subs, prefs, locs] = await Promise.all([
    sb.from('push_subscriptions').select('user_id,endpoint,p256dh,auth').in('user_id', ids),
    sb.from('notification_prefs').select('user_id,type').eq('push', false).in('user_id', ids),
    sb.from('user_settings').select('user_id,locale').in('user_id', ids),
  ])
  // อ่านค่าตั้งผู้ใช้ไม่ได้ = ไม่ส่ง (ส่งทั้งที่ผู้ใช้ปิดไว้แย่กว่าส่งพลาด); locale พลาดแค่ใช้ภาษาไทย
  if (prefs.error || subs.error) {
    console.error(
      '[dispatch-push] cannot read subscriptions/preferences; claimed rows will not be retried (at-most-once)',
      prefs.error?.message ?? subs.error?.message,
      `lost=${rows.length}`,
    )
    return NextResponse.json({ error: 'read failed', sent: 0 }, { status: 500 })
  }
  if (locs.error) console.error('[dispatch-push] cannot read locales', locs.error.message)
  const off = new Set((prefs.data ?? []).map((p) => `${p.user_id}:${p.type}`))
  const loc = new Map((locs.data ?? []).map((s) => [s.user_id as string, (s.locale === 'en' ? 'en' : 'th') as Locale]))
  const byUser = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>()
  for (const s of subs.data ?? []) byUser.set(s.user_id as string, [...(byUser.get(s.user_id as string) ?? []), s as never])

  const dead: string[] = []
  let sent = 0
  const queue: (() => Promise<void>)[] = []
  for (const j of jobs) {
    if (off.has(`${j.user}:${j.prefType}`)) continue
    const msg = j.build(loc.get(j.user) ?? 'th')
    for (const s of byUser.get(j.user) ?? []) {
      queue.push(async () => {
        const r = await sendPush(s, msg, j.urgent)
        if (r === 'ok') sent++
        else if (r === 'gone') dead.push(s.endpoint)
      })
    }
  }
  for (let i = 0; i < queue.length; i += 20) await Promise.allSettled(queue.slice(i, i + 20).map((f) => f()))
  if (dead.length) await sb.from('push_subscriptions').delete().in('endpoint', dead)

  return NextResponse.json({ sent, dropped: dead.length })
}

export const GET = run
export const POST = run