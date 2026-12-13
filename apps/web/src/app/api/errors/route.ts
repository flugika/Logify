import { createHash, randomBytes } from 'node:crypto'
import { getCurrentUserId } from '@/lib/auth/session'
import { clientIp } from '@/features/articles/lib/share/share-actor'
import { ingestError } from '@/lib/errors/ingest'
import { withApiMetrics } from '@/lib/monitor/api-metrics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY = 8192
// ตัดบอท/เครื่องมือออก (เหมือน /api/article-view): error จากบอทไม่ใช่ error ของผู้ใช้จริง
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|curl|wget|python-requests|axios|go-http/i
const done = () => new Response(null, { status: 204 }) // ตอบเหมือนกันเสมอ ไม่บอกผล

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return true // sendBeacon จากหน้าเดียวกันอาจไม่ส่ง Origin
  try {
    return new URL(origin).host === (req.headers.get('host') ?? new URL(req.url).host)
  } catch {
    return false
  }
}

// ไม่มี salt ใน production: ใช้ salt สุ่มต่อ instance แทนค่าคงที่ (ค่าคงที่ที่อยู่ในโค้ดทำให้ใครก็ย้อนแฮชจากช่วง IPv4 ได้)
// ข้อแลก: limit ต่อ IP หลวมขึ้นข้าม instance · ตั้ง SUPPORT_HASH_SALT เพื่อให้เข้มเต็มที่
const FALLBACK_SALT = randomBytes(16).toString('hex')
const salt = () =>
  process.env.SUPPORT_HASH_SALT ?? process.env.SHARE_STATS_SALT ?? (process.env.NODE_ENV === 'production' ? FALLBACK_SALT : 'logify-dev')

function hashIp(ip: string): string | null {
  if (!ip) return null
  return createHash('sha256').update(`err|${ip}|${salt()}`).digest('hex').slice(0, 32)
}

/** รับจาก lib/errors/client.ts: { name, message, stack, url, ctx } · kind บังคับเป็น 'client' (client ปลอมเป็น server ไม่ได้) */
async function handle(req: Request) {
  const ua = req.headers.get('user-agent') ?? ''
  if (!ua || BOT.test(ua) || !sameOrigin(req)) return done()
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return done()

  const raw = await req.text()
  if (raw.length > MAX_BODY) return done()
  let b: unknown
  try { b = JSON.parse(raw) } catch { return done() }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return done()
  const o = b as Record<string, unknown>
  const message = str(o.message)
  if (!message || !message.trim()) return done()

  let userId: string | null = null
  try { userId = await getCurrentUserId() } catch { /* ไม่ล็อกอิน/auth ล้ม = ไม่ผูกผู้ใช้ */ }

  await ingestError(
    { kind: 'client', name: str(o.name), message, stack: str(o.stack), url: str(o.url), ctx: o.ctx },
    { userId, ipHash: hashIp(clientIp(req.headers)), ua },
  )
  return done()
}

export const POST = withApiMetrics(handle, '/api/errors')
