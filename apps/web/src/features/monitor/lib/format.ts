import type { ApiSummary } from '../types'

export type Tone = 'ok' | 'info' | 'warn' | 'err' | 'mute'

export const fmtMs = (ms: number | null | undefined): string =>
  ms == null ? '–' : ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`

export const fmtNum = (n: number, locale: 'th' | 'en' = 'en'): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 10_000 ? `${(n / 1000).toFixed(1)}k`
      : n.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')

export const rate = (part: number, total: number): number => (total > 0 ? part / total : 0)

export const fmtPct = (x: number): string =>
  x <= 0 ? '0%' : x < 0.001 ? '<0.1%' : `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`

const p = (n: number, w = 2) => String(n).padStart(w, '0')
/** HH:MM:SS.mmm ตามเวลาของเครื่องผู้ดู */
export function clock(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(+d)) return '--:--:--.---'
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}
export function clockShort(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(+d) ? '--:--' : `${p(d.getHours())}:${p(d.getMinutes())}`
}

export const statusTone = (s: number): Tone => (s >= 500 ? 'err' : s >= 400 ? 'warn' : s >= 300 ? 'info' : s >= 200 ? 'ok' : 'mute')
export const latencyTone = (ms: number | null | undefined): Tone => (ms == null ? 'mute' : ms >= 2500 ? 'err' : ms >= 1000 ? 'warn' : 'ok')

const NAMES: Record<number, string> = {
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved', 302: 'Found', 304: 'Not Modified', 307: 'Temp Redirect', 308: 'Perm Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 410: 'Gone',
  422: 'Unprocessable', 429: 'Too Many Requests', 500: 'Internal Error', 502: 'Bad Gateway', 503: 'Unavailable', 504: 'Gateway Timeout',
}
export const statusName = (s: number): string => NAMES[s] ?? ''

export type Health = { level: 'idle' | 'ok' | 'degraded' | 'down'; reasons: ('5xx' | 'slow' | 'alerts')[] }

/** สุขภาพรวมจากสรุป API: ไม่มีทราฟฟิก = idle · 5xx >= 20% = down · 5xx >= 2% / p95 >= 2s / มี alert = degraded */
export function healthOf(s: ApiSummary | null | undefined): Health {
  if (!s || s.totals.n === 0) return { level: 'idle', reasons: [] }
  const r5 = rate(s.totals.s5xx, s.totals.n)
  if (s.totals.n >= 20 && r5 >= 0.2) return { level: 'down', reasons: ['5xx'] }
  const reasons: Health['reasons'] = []
  if (s.totals.n >= 20 && r5 >= 0.02) reasons.push('5xx')
  if ((s.totals.p95_ms ?? 0) >= 2000) reasons.push('slow')
  if (s.alerts.length > 0) reasons.push('alerts')
  return { level: reasons.length ? 'degraded' : 'ok', reasons }
}
