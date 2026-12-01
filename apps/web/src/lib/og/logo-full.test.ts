// apps/web/src/lib/og/logo-full.test.ts   P3   OGC-LOGO-01
import { describe, expect, it } from 'vitest'
import { LOGO_FULL } from './logo-full'

describe('LOGO_FULL', () => {
    it('OGC-LOGO-01 has the viewBox size and two SVG path strings (ink + accent) that start with a move command and contain only path characters', () => {
        expect(LOGO_FULL.w).toBeGreaterThan(0); expect(LOGO_FULL.h).toBeGreaterThan(0)
        for (const d of [LOGO_FULL.ink, LOGO_FULL.acc]) {
            expect(d.length).toBeGreaterThan(100)
            expect(d.startsWith('M')).toBe(true)
            expect(d).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\-\s]+$/)
        }
        expect(LOGO_FULL.ink).not.toBe(LOGO_FULL.acc)
    })
})
