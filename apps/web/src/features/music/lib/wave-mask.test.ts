// apps/web/src/features/music/lib/wave-mask.test.ts   P3   UT-WAVE-01..
import { describe, expect, it, vi } from 'vitest'
import { WAVE_MASK } from './wave-mask'

const svg = () => decodeURIComponent(WAVE_MASK.slice('url("data:image/svg+xml,'.length, -2))

describe('WAVE_MASK', () => {
    it('UT-WAVE-01 is a CSS url() with a URL-encoded SVG data URI', () => {
        expect(WAVE_MASK.startsWith('url("data:image/svg+xml,')).toBe(true); expect(WAVE_MASK.endsWith('")')).toBe(true)
        expect(WAVE_MASK.slice(5, -2)).not.toMatch(/[<>"]/)
    })
    it('UT-WAVE-02 decodes to a stretchable 240x32 SVG with 48 black bars', () => {
        const s = svg()
        expect(s).toContain('xmlns="http://www.w3.org/2000/svg"'); expect(s).toContain('viewBox="0 0 240 32"'); expect(s).toContain('preserveAspectRatio="none"')
        expect(s).toContain('fill="#000"'); expect(s.match(/<rect /g)).toHaveLength(48)
    })
    it('UT-WAVE-03 every bar is inside the viewBox, at least 6 high, and vertically centred', () => {
        for (const m of svg().matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
            const [x, y, w, h] = m.slice(1).map(Number)
            expect(x).toBeGreaterThanOrEqual(0); expect(x + w).toBeLessThanOrEqual(240)
            expect(h).toBeGreaterThanOrEqual(6); expect(y).toBeGreaterThanOrEqual(0); expect(y + h).toBeLessThanOrEqual(32.01)
            expect(y).toBeCloseTo((32 - h) / 2, 1)
        }
    })
    it('UT-WAVE-04 is deterministic (same string on server and client)', async () => {
        vi.resetModules()
        expect((await import('./wave-mask')).WAVE_MASK).toBe(WAVE_MASK)
    })
})
