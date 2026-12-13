import { toErrorLike, type ErrorLike } from './error-like'

// ตัวส่ง error จากเบราว์เซอร์ (ไม่ import อะไรจาก server) · ส่งแบบ beacon ไม่บล็อกหน้า ไม่ throw
export const REPORT_ENDPOINT = '/api/errors'
const MAX_PER_PAGE = 5

const NOISE = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Non-Error promise rejection/i,
  /\bAbortError\b/,
  /The operation was aborted/i,
  /The user aborted a request/i,
]
const EXTENSION = /(?:chrome|moz|safari|safari-web)-extension:\/\//

let sent = 0
const seen = new Set<string>()

/** ข้าม error ที่ไม่ใช่ความผิดของเรา: extension ของเบราว์เซอร์, ResizeObserver, request ที่ถูกยกเลิก */
export function shouldIgnore(e: ErrorLike): boolean {
  if (!e.message.trim() && !e.stack) return true
  if (NOISE.some((r) => r.test(e.message) || r.test(e.name))) return true
  return !!e.stack && EXTENSION.test(e.stack)
}

export function reportClientError(err: unknown, ctx: Record<string, string | undefined> = {}): void {
  try {
    if (typeof window === 'undefined' || sent >= MAX_PER_PAGE) return
    const e = toErrorLike(err)
    if (shouldIgnore(e)) return
    const key = `${e.name}|${e.message}|${(e.stack ?? '').split('\n')[1] ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    sent++

    const body = JSON.stringify({
      name: e.name,
      message: e.message.slice(0, 500),
      stack: e.stack?.slice(0, 4000),
      url: window.location.pathname,
      ctx: {
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        theme: document.documentElement.dataset.theme ?? 'system',
        ...ctx,
      },
    })
    if (typeof navigator !== 'undefined' && navigator.sendBeacon?.(REPORT_ENDPOINT, new Blob([body], { type: 'application/json' }))) return
    void fetch(REPORT_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {})
  } catch { /* ห้ามให้ตัวรายงานทำให้เกิด error ซ้อน */ }
}

/** ผูก window.onerror + unhandledrejection · คืนฟังก์ชันถอดออก */
export function installGlobalHandlers(): () => void {
  const onError = (ev: ErrorEvent) => reportClientError(ev.error ?? ev.message, { source: 'onerror' })
  const onRejection = (ev: PromiseRejectionEvent) => reportClientError(ev.reason, { source: 'rejection' })
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

/** ใช้ใน test เท่านั้น */
export const _resetClientReporter = () => { sent = 0; seen.clear() }
