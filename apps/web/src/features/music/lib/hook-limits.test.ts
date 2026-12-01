// apps/web/src/features/music/lib/hook-limits.test.ts  ·  UT-HOOK-01 (P2)
import { describe, it, expect } from 'vitest'
import { HOOK_MIN_MS, HOOK_MAX_MS } from './hook-limits'

describe('hook-limits', () => {
  it('MIN < MAX และเป็นจำนวนเต็มมิลลิวินาทีบวก', () => {
    expect(Number.isInteger(HOOK_MIN_MS)).toBe(true)
    expect(Number.isInteger(HOOK_MAX_MS)).toBe(true)
    expect(HOOK_MIN_MS).toBeGreaterThan(0)
    expect(HOOK_MIN_MS).toBeLessThan(HOOK_MAX_MS)
  })
  it('lock ค่า 5 วินาที–60 วินาที (ต้องตรงกฎใน DB — ดู DB-MUS-02 / F-NEW-25)', () => {
    expect(HOOK_MIN_MS).toBe(5000)
    expect(HOOK_MAX_MS).toBe(60000)
  })
})
