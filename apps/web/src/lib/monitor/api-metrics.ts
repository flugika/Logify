/**
 * ตัววัด API (เก็บเป็นตัวนับ ไม่ใช่ทุก request): ต่อ route + method + status นับจำนวน, รวมเวลา, ค่าสูงสุด และ histogram 7 ช่อง
 * - สะสมในหน่วยความจำของ instance แล้ว flush เป็นก้อนทุก ~5 วินาที (หรือเมื่อครบ 100 ชุด) -> ไม่เพิ่ม DB call ต่อ request
 * - ช่อง (ms): <=50 | <=100 | <=250 | <=500 | <=1000 | <=2500 | >2500  (ต้องตรงกับ _hist_pct ใน migration)
 * - ไม่เก็บ query string / header / ผู้ใช้ใดๆ · ไม่ throw · ปิดเองตอนรันเทสต์
 * ใช้: export const GET = withApiMetrics(handler, '/api/article-card/[slug]')   (ใส่ pattern ของ route ไม่ใช่ URL จริง)
 * ข้อจำกัด: instance ที่ถูกพักก่อน flush อาจเสียตัวนับท้ายๆ ได้ (ตัวเลขเป็นค่าประมาณที่ดีพอสำหรับดูแนวโน้ม/ตัวที่ช้า)
 */
export const BOUNDS = [50, 100, 250, 500, 1000, 2500] as const
export const SLOW_MS = 1500
export const FLUSH_MS = 5000
const MAX_CELLS = 100
const MAX_ROWS = 200
const MAX_SLOW = 50
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
const ROUTE_OK = /^\/[A-Za-z0-9/_.:@[\]-]{0,119}$/

export const bucketOf = (ms: number): number => {
  for (let i = 0; i < BOUNDS.length; i++) if (ms <= BOUNDS[i]) return i
  return BOUNDS.length
}

type Cell = { route: string; method: string; status: number; n: number; sumMs: number; maxMs: number; buckets: number[] }
type Slow = { route: string; method: string; status: number; ms: number }

const cells = new Map<string, Cell>()
let slow: Slow[] = []
let lastFlush = Date.now()
let timer: ReturnType<typeof setTimeout> | null = null
let enabled = process.env.NODE_ENV !== 'test'

export const _setEnabled = (v: boolean) => { enabled = v }
export const _reset = () => { cells.clear(); slow = []; lastFlush = Date.now(); if (timer) clearTimeout(timer); timer = null }

export function recordApi(route: string, method: string, status: number, ms: number): void {
  try {
    if (!enabled) return
    const m = method.toUpperCase()
    if (!METHODS.has(m) || !ROUTE_OK.test(route) || !Number.isFinite(status) || status < 100 || status > 599 || !Number.isFinite(ms)) return
    const d = Math.min(Math.max(Math.round(ms), 0), 600_000)
    const key = `${m} ${route} ${status}`
    let c = cells.get(key)
    if (!c) { c = { route, method: m, status, n: 0, sumMs: 0, maxMs: 0, buckets: new Array(BOUNDS.length + 1).fill(0) }; cells.set(key, c) }
    c.n++; c.sumMs += d; c.maxMs = Math.max(c.maxMs, d); c.buckets[bucketOf(d)]++
    if (d >= SLOW_MS && slow.length < MAX_SLOW) slow.push({ route, method: m, status, ms: d })

    if (cells.size >= MAX_CELLS || Date.now() - lastFlush >= FLUSH_MS) void flushApi()
    else if (!timer) {
      timer = setTimeout(() => { timer = null; void flushApi() }, FLUSH_MS)
      ;(timer as { unref?: () => void }).unref?.()
    }
  } catch { /* วัดพลาดต้องไม่กระทบ request */ }
}

/** ส่งตัวนับที่สะสมไว้ลง DB (service role) · ไม่ throw */
export async function flushApi(): Promise<void> {
  const rows = [...cells.values()].slice(0, MAX_ROWS).map((c) => ({
    route: c.route, method: c.method, status: c.status, n: c.n, sum_ms: Math.round(c.sumMs), max_ms: Math.round(c.maxMs), buckets: c.buckets,
  }))
  const slowRows = slow.slice(0, MAX_SLOW)
  cells.clear(); slow = []; lastFlush = Date.now()
  if (timer) { clearTimeout(timer); timer = null }
  if (rows.length === 0) return
  try {
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const { error } = await createAdminClient().rpc('api_stats_ingest_svc', { p_rows: rows, p_slow: slowRows })
    if (error) console.error('[api_metrics]', error.message)
  } catch (e) {
    console.error('[api_metrics]', e)
  }
}

/** ห่อ route handler: วัดเวลา + status (โยน error = นับเป็น 500 แล้วโยนต่อเหมือนเดิม) */
export function withApiMetrics<A extends unknown[]>(handler: (...a: A) => Response | Promise<Response>, route: string) {
  return async (...args: A): Promise<Response> => {
    const t0 = performance.now()
    const method = ((args[0] as { method?: string } | undefined)?.method ?? 'GET').toUpperCase()
    try {
      const res = await handler(...args)
      recordApi(route, method, res.status, performance.now() - t0)
      return res
    } catch (e) {
      recordApi(route, method, 500, performance.now() - t0)
      throw e
    }
  }
}
