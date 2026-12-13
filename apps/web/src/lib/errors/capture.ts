import { toErrorLike } from './error-like'
import { ingestNormalized, normalizeError, type ErrorKind } from './ingest'

/**
 * บันทึก error ฝั่งเซิร์ฟเวอร์ (เรียกจาก instrumentation.ts หรือจาก catch ใน server action / route เอง)
 *   try { ... } catch (e) { await captureServerError(e, { kind: 'action', ctx: { where: 'setFoo' } }); return fail }
 * ไม่ throw · กันซ้ำในเครื่องเดียวกัน 1 วินาทีต่อ fingerprint เพื่อไม่ให้พายุ error ถล่ม DB
 */
const recent = new Map<string, number>()
const MIN_GAP_MS = 1000
// ปิดเองตอนรันเทสต์ของ repo (ไม่ให้ไปแตะ DB / ไม่ให้ log รก) · เทสต์ของ capture เปิดเองด้วย _enableCapture
let enabled = process.env.NODE_ENV !== 'test'
export const _enableCapture = (v: boolean) => { enabled = v }

export async function captureServerError(
  err: unknown,
  o: { kind?: Exclude<ErrorKind, 'client'>; url?: string; ctx?: Record<string, unknown>; userId?: string | null } = {},
): Promise<void> {
  try {
    if (!enabled) return
    const e = toErrorLike(err)
    const n = normalizeError({ kind: o.kind ?? 'server', name: e.name, message: e.message, stack: e.stack, url: o.url, ctx: o.ctx })
    if (!n) return
    const now = Date.now()
    const last = recent.get(n.fingerprint)
    if (last !== undefined && now - last < MIN_GAP_MS) return
    if (recent.size > 200) recent.clear()
    recent.set(n.fingerprint, now)
    await ingestNormalized(n, { userId: o.userId ?? null })
  } catch (x) {
    console.error('[captureServerError]', x)
  }
}

/** ใช้ใน test เท่านั้น */
export const _resetCaptureThrottle = () => recent.clear()
