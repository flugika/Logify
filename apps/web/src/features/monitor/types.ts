import type { ErrorKind, ErrorStatus } from '@/features/errors/types'

export const API_WINDOWS = [15, 60, 360, 1440, 10080] as const
export type ApiWindow = (typeof API_WINDOWS)[number]
export const isApiWindow = (v: unknown): v is ApiWindow => (API_WINDOWS as readonly unknown[]).includes(v)

export type ApiTotals = {
  n: number; s2xx: number; s3xx: number; s4xx: number; s5xx: number
  avg_ms: number | null; p50_ms: number | null; p95_ms: number | null; p99_ms: number | null; max_ms: number
}
export type ApiRoute = {
  route: string; method: string; n: number; e4xx: number; e5xx: number
  avg_ms: number | null; p50_ms: number | null; p95_ms: number | null; max_ms: number
}
export type ApiStatusRow = { status: number; n: number }
export type ApiBin = { t: string; n: number; s2: number; s3: number; s4: number; s5: number }
export type ApiSlow = { at: string; route: string; method: string; status: number; ms: number }
export type ApiAlert = { type: '5xx_rate' | 'slow'; route: string; method: string; n: number; rate?: number; p95_ms?: number }

export type ApiSummary = {
  window_minutes: number
  bin_minutes: number
  generated_at: string
  totals: ApiTotals
  by_status: ApiStatusRow[]
  routes: ApiRoute[]
  timeline: ApiBin[]
  slow: ApiSlow[]
  alerts: ApiAlert[]
}

export type TailLine = {
  id: number; at: string; group_id: string; kind: ErrorKind; name: string | null; message: string
  url: string | null; locale: 'th' | 'en' | null; release: string | null; status: ErrorStatus; count: number; fp: string
}

export type MonErr = 'forbidden' | 'not_ready' | 'bad_window' | 'failed'
