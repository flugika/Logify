import { describe, it, expect } from 'vitest'
import { clock, clockShort, fmtMs, fmtNum, fmtPct, healthOf, latencyTone, rate, statusName, statusTone } from './format'
import type { ApiSummary } from '../types'

const sum = (o: Partial<ApiSummary['totals']> = {}, alerts: ApiSummary['alerts'] = []): ApiSummary => ({
  window_minutes: 60, bin_minutes: 1, generated_at: '', by_status: [], routes: [], timeline: [], slow: [], alerts,
  totals: { n: 100, s2xx: 100, s3xx: 0, s4xx: 0, s5xx: 0, avg_ms: 50, p50_ms: 40, p95_ms: 200, p99_ms: 400, max_ms: 900, ...o },
})

describe('monitor format', () => {
  it('MON-FMT-01 fmtMs', () => {
    expect([fmtMs(null), fmtMs(0), fmtMs(312.4), fmtMs(1500), fmtMs(12_345)]).toEqual(['–', '0ms', '312ms', '1.50s', '12.3s'])
  })
  it('MON-FMT-02 fmtNum / fmtPct / rate', () => {
    expect([fmtNum(950), fmtNum(12_400), fmtNum(2_500_000)]).toEqual(['950', '12.4k', '2.5M'])
    expect([fmtPct(0), fmtPct(0.0004), fmtPct(0.034), fmtPct(0.5)]).toEqual(['0%', '<0.1%', '3.4%', '50%'])
    expect([rate(1, 4), rate(1, 0)]).toEqual([0.25, 0])
  })
  it('MON-FMT-03 clock formats local time with ms and survives bad input', () => {
    const iso = new Date(2026, 11, 7, 9, 5, 3, 42).toISOString()
    expect(clock(iso)).toBe('09:05:03.042')
    expect(clockShort(iso)).toBe('09:05')
    expect(clock('nope')).toBe('--:--:--.---')
  })
  it('MON-FMT-04 tones and status names', () => {
    expect([200, 304, 404, 500, 101].map(statusTone)).toEqual(['ok', 'info', 'warn', 'err', 'mute'])
    expect([null, 100, 1200, 3000].map(latencyTone)).toEqual(['mute', 'ok', 'warn', 'err'])
    expect(statusName(404)).toBe('Not Found'); expect(statusName(299)).toBe('')
  })
  it('MON-FMT-05 healthOf: idle / ok / degraded / down', () => {
    expect(healthOf(null).level).toBe('idle')
    expect(healthOf(sum({ n: 0 })).level).toBe('idle')
    expect(healthOf(sum()).level).toBe('ok')
    expect(healthOf(sum({ s5xx: 3 }))).toEqual({ level: 'degraded', reasons: ['5xx'] })
    expect(healthOf(sum({ p95_ms: 2500 })).reasons).toEqual(['slow'])
    expect(healthOf(sum({}, [{ type: 'slow', route: '/x', method: 'GET', n: 30, p95_ms: 3000 }])).reasons).toEqual(['alerts'])
    expect(healthOf(sum({ s5xx: 30 })).level).toBe('down')
    expect(healthOf(sum({ n: 10, s5xx: 10 })).level).toBe('ok') // ตัวอย่างน้อยเกินไป ไม่ตัดสิน
  })
})
